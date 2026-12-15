import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { A, B, jpeg, movie, heif } from './fixtures.mjs'

const run = (...args) => spawnSync(process.execPath, ['src/cli.mjs', ...args], { encoding: 'utf8' })

async function fixture(t) {
  const path = await mkdtemp(join(tmpdir(), 'stillpair-test-'))
  t.after(() => rm(path, { recursive: true, force: true }))
  await mkdir(join(path, 'videos'))
  await writeFile(join(path, '山.jpg'), jpeg(A))
  await writeFile(join(path, 'videos', 'b.MOV'), movie(A))
  await writeFile(join(path, 'notes.txt'), 'unsupported')
  return path
}

test('recursive JSON uses relative paths, reads originals without changing them', async t => {
  const dir = await fixture(t)
  const scan = run('--json', '--check', dir)
  assert.equal(scan.status, 0, scan.stderr)
  assert.ok(!scan.stdout.includes(dir))
  const report = JSON.parse(scan.stdout)
  assert.equal(report.summary.files, 2)
  assert.equal(report.summary.skipped, 1)
  assert.equal(report.summary.counts.paired, 1)
  assert.deepEqual(report.groups[0].files.map(f => f.path), ['山.jpg', 'videos/b.MOV'])
  assert.deepEqual(await readFile(join(dir, '山.jpg')), jpeg(A))
  assert.deepEqual(await readFile(join(dir, 'videos', 'b.MOV')), movie(A))
})

test('summary removes filenames and IDs, --check signals review, CSV is usable', async t => {
  const dir = await fixture(t)
  await writeFile(join(dir, 'private.heic'), heif(B))
  const response = run('--check', '--summary', dir)
  assert.equal(response.status, 1)
  assert.equal(JSON.parse(response.stdout).review, 1)
  assert.doesNotMatch(response.stdout, /private|B4427|山/)
  const csv = run('--csv', dir)
  assert.equal(csv.status, 0)
  assert.match(csv.stdout, /"missing-video".*"private.heic"/)
  assert.equal(csv.stdout.trim().split(/\r?\n/).length, 4)
})

test('multiple explicit paths do not conflate same stems from separate folders', async t => {
  const dir = await fixture(t)
  const x = join(dir, 'x.jpg')
  const y = join(dir, 'videos', 'x.mov')
  await writeFile(x, jpeg(A))
  await writeFile(y, movie(B))
  const scan = run('--json', x, y, x)
  const { summary } = JSON.parse(scan.stdout)
  assert.equal(summary.files, 2)
  assert.equal(summary.counts.conflict, 0)
  assert.equal(summary.review, 2)
  assert.equal(JSON.parse(run('--summary', dir, x).stdout).files, 4)
})

test('help, empty input and option errors use predictable exits', async t => {
  const dir = await fixture(t)
  assert.match(run('--help').stdout, /--check/)
  for (const args of [[], ['--unknown'], ['--csv', '--json', dir], [join(dir, 'none')], [join(dir, 'notes.txt')]]) {
    const response = run(...args)
    assert.equal(response.status, 2)
    assert.match(response.stderr, /^StillPair:/)
    assert.equal(response.stdout, '')
  }
})
