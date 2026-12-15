import { check, identifier, text, uniqueId, view } from './binary.mjs'

function directory(bytes, orderOffset) {
  const order = text(bytes, orderOffset, 2)
  check(order === 'II' || order === 'MM')
  const data = view(bytes)
  const little = order === 'II'
  const u16 = i => data.getUint16(i, little)
  const u32 = i => data.getUint32(i, little)
  function find(offset, tag) {
    const count = u16(offset)
    check(offset + 2 + count * 12 <= bytes.length)
    let entry
    for (let i = 0, p = offset + 2; i < count; i++, p += 12) {
      if (u16(p) !== tag) continue
      check(!entry)
      entry = { type: u16(p + 2), count: u32(p + 4), offset: u32(p + 8) }
    }
    return entry
  }
  return { find, u16, u32 }
}

// The Apple MakerNote contains its own byte order and offset origin. Nearby
// UUIDs (image, burst, etc.) are unrelated and must never be used as a fallback.
export function exifId(tiff) {
  const root = directory(tiff, 0)
  check(root.u16(2) === 42)
  const pointer = root.find(root.u32(4), 0x8769)
  if (!pointer) return null
  check(pointer.type === 4 && pointer.count === 1)
  const note = root.find(pointer.offset, 0x927c)
  if (!note || note.count < 10) return null
  check(note.offset + note.count <= tiff.length)
  const bytes = tiff.subarray(note.offset, note.offset + note.count)
  if (text(bytes, 0, 10) !== 'Apple iOS\0') return null
  const apple = directory(bytes, 12)
  const id = apple.find(14, 0x0011)
  if (!id) return null
  check(id.type === 2 && id.count >= 36 && id.count <= 64, 'invalid-id')
  return identifier(text(bytes, id.offset, id.count))
}

export async function jpegId(file) {
  const ids = []
  let pos = 2 // SOI
  while (pos < file.size) {
    let marker = (await file.read(pos++, 1))[0]
    check(marker === 0xff)
    while (marker === 0xff) marker = (await file.read(pos++, 1))[0]
    if (marker === 0xda || marker === 0xd9) return uniqueId(ids)
    if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue
    check(marker !== 0 && marker !== 0xd8)
    const length = view(await file.read(pos, 2)).getUint16(0)
    check(length >= 2 && pos + length <= file.size)
    if (marker === 0xe1 && length >= 8) {
      const segment = await file.read(pos + 2, length - 2)
      if (text(segment, 0, 6) === 'Exif\0\0') ids.push(exifId(segment.subarray(6)))
    }
    pos += length
  }
  check(false)
}
