import test from 'node:test'
import assert from 'node:assert/strict'
import { runScan } from '../web/files.mjs'
import { analyze } from '../src/pairs.mjs'
import { A, jpeg, movie } from './fixtures.mjs'

const photo = new File([jpeg(A)], '山.jpg')
const video = new File([movie(A)], 'renamed.mov')
const legacy = file => ({ isFile: true, name: file.name, file: cb => cb(file) })
const dropped = entry => ({ kind: 'file', getAsFile: () => null, webkitGetAsEntry: () => entry })
async function read(items) {
  const { records, skipped } = await runScan({ items }, new AbortController().signal, () => {}, 1)
  return analyze(records, skipped)
}

test('drop reads loose files even if the legacy file method is unavailable', async () => {
  const items = [photo, video].map(file => ({ ...dropped({ isFile: true }), getAsFile: () => file }))
  assert.equal((await read(items)).summary.counts.paired, 1)
})

test('legacy directory readers return multiple batches before an empty batch', async () => {
  const batches = [[legacy(photo)], [legacy(video)], []]
  const item = dropped({
    name: 'Album', isDirectory: true,
    createReader: () => ({ readEntries: resolve => resolve(batches.shift()) }),
  })
  const report = await read([item])
  assert.equal(report.summary.counts.paired, 1)
  assert.equal(report.groups[0].files[0].path, 'Album/山.jpg')
  assert.equal(batches.length, 0)
})

test('failed handle traversal discards partial results before legacy fallback', async () => {
  const item = dropped(legacy(photo))
  item.getAsFileSystemHandle = async () => ({
    name: 'Folder', kind: 'directory',
    async *values() {
      yield { name: photo.name, kind: 'file', getFile: () => photo }
      throw new Error('Unavailable')
    },
  })
  const report = await read([item, dropped(legacy(video))])
  assert.equal(report.summary.files, 2)
  assert.equal(report.summary.counts.paired, 1)
})

test('all handle requests start synchronously while drag data is available', async () => {
  let active = true
  let requests = 0
  const items = [photo, video].map(file => ({
    kind: 'file',
    getAsFile: () => null,
    async getAsFileSystemHandle() {
      if (active) requests++
      return { kind: 'file', name: file.name, getFile: async () => file }
    },
  }))
  const result = read(items)
  active = false
  assert.equal((await result).summary.counts.paired, 1)
  assert.equal(requests, 2)
})
