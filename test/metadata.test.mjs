import test from 'node:test'
import assert from 'node:assert/strict'
import { inspect, fileKind } from '../src/metadata.mjs'
import { supported } from '../src/scan.mjs'
import { A, B, bytes, box, n, jpeg, heif, movie, memory } from './fixtures.mjs'

const parse = (data, path = 'image.jpg') => inspect(path, memory(data))

test('extensions, case, unsupported files and AppleDouble sidecars', () => {
  for (const ext of ['Jpg', 'jpeg', 'HEIC', 'HEIF']) assert.equal(fileKind('📷.' + ext), 'photo')
  for (const ext of ['MOV', 'mp4', 'M4V']) assert.equal(fileKind('x.' + ext), 'video')
  for (const path of ['a.HEIC.png', 'a', 'xmp', '._image.jpg', 'folder/._clip.mov']) {
    assert.equal(supported(path), false)
  }
})

test('JPEG reads Apple tag 17 in both byte orders, independent of the outer TIFF', async () => {
  for (const little of [true, false]) {
    for (const noteLittle of [true, false]) {
      const result = await parse(jpeg(A.toLowerCase(), { little, noteLittle }))
      assert.deepEqual(result, { path: 'image.jpg', format: 'JPEG', kind: 'photo', id: A, wrongKind: false })
    }
  }
})

test('unrelated UUIDs and text after the image are not evidence', async () => {
  assert.equal((await parse(jpeg(A, { tag: 0x15 }))).id, null)
  assert.equal((await parse(bytes(jpeg(), 'Apple iOS', B))).id, null)
  assert.equal((await parse(movie(null), 'a.mov')).id, null)
  assert.equal((await parse(bytes(box('mdat', movie(A)), movie(null)), 'a.mov')).id, null)
})

test('HEIF finds the Exif item in mdat or idat, including split and wide extents', async () => {
  for (const embedded of [true, false]) {
    for (const wide of [true, false]) {
      for (const split of [true, false]) {
        const file = heif(B, { embedded, wide, split, prefix: !embedded })
        const result = await parse(file, 'image.HEIC')
        assert.equal(result.id, B)
        assert.equal(result.format, 'HEIF')
      }
    }
  }
})

test('MOV resolves one-based key indexes even when ilst is out of order', async () => {
  for (const full of [true, false]) {
    for (const udta of [true, false]) {
      const result = await parse(movie(A, { full, udta, utf16: udta }), 'clip.mp4')
      assert.equal(result.id, A)
      assert.equal(result.format, 'QuickTime')
      assert.equal(result.wrongKind, false)
    }
  }
})

test('a movie carrying an image extension is still a movie', async () => {
  const result = await parse(movie(A), 'IMG_0012.HEIC')
  assert.equal(result.kind, 'video')
  assert.equal(result.wrongKind, true)
  assert.equal((await parse(jpeg(A), 'really.mov')).wrongKind, true)
})

test('large movies skip a 6 GiB mdat and read the metadata at the end', async () => {
  const start = 6 * 1024 ** 3
  const header = bytes(n(1), 'mdat', n(start, 8))
  const tail = movie(A)
  let requested = 0
  const result = await inspect('long.mov', {
    size: start + tail.length,
    async read(pos, count) {
      requested += count
      if (pos === 0) return bytes(header, Buffer.alloc(count - header.length))
      assert.equal(pos, start)
      return tail
    },
  })
  assert.equal(result.id, A)
  assert.ok(requested < 32768)
})

test('empty, malformed and conflicting metadata stay separate from unmarked media', async () => {
  for (const file of [
    Buffer.alloc(0), bytes([255, 216]), jpeg(A).subarray(0, 18), bytes(n(3), 'meta'),
    bytes(n(1), 'moov', n(8, 8)), heif(B).subarray(0, 120), bytes(n(44), 'meta'),
  ]) assert.equal((await parse(file)).error, 'malformed')
  assert.equal((await parse(movie('not-a-uuid'))).error, 'invalid-id')
  assert.equal((await parse(jpeg('0'.repeat(36)))).error, 'invalid-id')
  assert.equal((await parse(movie(A, { other: B }))).error, 'conflicting-ids')
  assert.equal((await parse(movie(A, { other: A }))).id, A)
})

test('metadata budget, unavailable files and cancellation', async () => {
  assert.equal((await parse(box('ftyp', Buffer.alloc(8000)))).error, 'limit')
  assert.equal((await inspect('a.jpg', { size: 9, read: () => new Uint8Array() })).error, 'read-error')
  await assert.rejects(inspect('a.jpg', { size: 9, read() { throw new DOMException('', 'AbortError') } }),
    { name: 'AbortError' })
})
