import test from 'node:test'
import assert from 'node:assert/strict'
import { analyze, toCSV } from '../src/pairs.mjs'
import { scan } from '../src/scan.mjs'
import { fileKind, failedFile } from '../src/metadata.mjs'
import { A, B } from './fixtures.mjs'

const file = (path, id = null) => ({ path, kind: fileKind(path), id })
const group = (...files) => analyze(files).groups[0]

test('a renamed video in another folder still pairs by ID', () => {
  const g = group(file('one/IMG_001.JPG', A), file('two/sunset.mov', A))
  assert.equal(g.status, 'paired')
  assert.deepEqual(g.flags, ['renamed', 'separate'])
  assert.equal(g.review, false)
})

test('two unmatched, disagreeing IDs with a shared stem form one conflict', () => {
  const g = group(file('trip/IMG_2.HEIC', A), file('trip/img_2.mov', B))
  assert.equal(g.status, 'conflict')
  assert.equal(g.files.length, 2)
  assert.equal(g.review, true)
})

test('crossed filenames preserve both ID pairs and flag both for review', () => {
  const files = [file('x.jpg', A), file('x.mov', B), file('y.heic', B), file('y.mp4', A)]
  const { groups, summary } = analyze(files)
  assert.equal(summary.counts.paired, 2)
  assert.equal(summary.review, 2)
  for (const g of groups) {
    assert.ok(g.flags.includes('name-clash'))
    assert.equal(g.files[0].id, g.files[1].id)
  }
})

test('no filename-only hint across different paths or browser selections', () => {
  assert.equal(group(file('a/x.jpg'), file('a/X.mov')).status, 'name-only')
  assert.equal(group(file('a/x.jpg'), file('a/x.mov', A)).status, 'name-only')
  assert.equal(analyze([file('a/x.jpg'), file('b/x.mov')]).summary.counts.unmarked, 2)
  assert.equal(analyze([file('x.jpg'), { ...file('x.mov'), batch: 2 }]).summary.counts.unmarked, 2)
  assert.equal(analyze([file('x.jpg'), file('x.mov'), file('x.heic')]).summary.counts.unmarked, 3)
})

test('copies are grouped without picking a winner, including one-sided copies', () => {
  const assets = [file('a.jpg', A), file('b.heic', A), file('a.mov', A)]
  assert.equal(analyze(assets).summary.counts.multiple, 1)
  assert.equal(group(...assets.slice(0, 2)).status, 'multiple')
  assert.equal(group(assets[0]).status, 'missing-video')
  assert.equal(group(assets[2]).status, 'missing-photo')
})

test('unreadable, unmarked and wrong extensions are distinct', () => {
  const { summary } = analyze([failedFile('b.jpg'), file('b.mov'), { ...file('a.jpg'), wrongKind: true }], 3)
  assert.equal(summary.review, 2)
  assert.equal(summary.counts.unreadable, 1)
  assert.equal(summary.counts.unmarked, 2)
  assert.equal(summary.skipped, 3)
})

test('each record is counted once, independent of enumeration order', () => {
  const files = Array.from({ length: 1200 }, (_, i) =>
    file(`folder${i % 7}/${i}.${i % 2 ? 'JPG' : 'mov'}`, i % 4 === 0 ? null : String(i % 107)))
  const report = analyze(files)
  assert.deepEqual(report, analyze(files.reverse()))
  const rows = report.groups.flatMap(g => g.files)
  assert.equal(rows.length, files.length)
  assert.equal(new Set(rows).size, files.length)
  assert.equal(Object.values(report.summary.counts).reduce((a, b) => a + b), report.groups.length)
})

test('CSV quotes filenames and neutralizes spreadsheet formulas', () => {
  const csv = toCSV(analyze([file('  =HYPERLINK("x", "x").jpg'), file('猫,⛰️.heic'), file('@x.mov')]))
  assert.ok(csv.includes(`"'  =HYPERLINK(""x"", ""x"").jpg"`))
  assert.ok(csv.includes(`"'@x.mov"`))
  assert.ok(csv.includes('"猫,⛰️.heic"'))
  assert.equal(csv.trim().split('\r\n').length, 4)
})

test('scans retain order, bound concurrency and respond to cancellation', async () => {
  let running = 0
  let peak = 0
  const items = Array.from({ length: 40 }, (_, i) => i)
  const results = await scan(items, async i => {
    peak = Math.max(peak, ++running)
    await new Promise(resolve => setImmediate(resolve))
    running--
    return i
  })
  assert.ok(peak <= 6 && peak > 1)
  assert.deepEqual(results, items)
  const controller = new AbortController()
  await assert.rejects(scan(items, async () => controller.abort(), controller), { name: 'AbortError' })
})
