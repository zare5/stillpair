import { boxes, check, payload, text, uniqueId, view } from './binary.mjs'
import { exifId } from './exif.mjs'

// HEIF stores Exif as an item. iinf names the item and iloc gives one or more
// byte ranges, independent of where the compressed image data is stored.
async function exifItems(file, info) {
  check(info.end - info.data >= 6)
  const header = await file.read(info.data, Math.min(8, info.end - info.data))
  const wide = header[0] !== 0
  const count = wide ? view(header).getUint32(4) : view(header).getUint16(4)
  const ids = new Set()
  let found = 0
  for await (const entry of boxes(file, info.data + (wide ? 8 : 6), info.end)) {
    if (entry.type !== 'infe') continue
    found++
    const item = await file.read(entry.data, Math.min(16, entry.end - entry.data))
    check(item.length >= 8 && item[0] <= 3, 'unsupported')
    const v3 = item[0] === 3
    const id = v3 ? view(item).getUint32(4) : view(item).getUint16(4)
    const pos = v3 ? 10 : 8
    if (item.length >= pos + 4 && text(item, pos, 4) === 'Exif') {
      check(view(item).getUint16(pos - 2) === 0, 'unsupported')
      ids.add(id)
    }
  }
  check(count === found)
  return ids
}

function locations(bytes, wanted, idat, fileSize) {
  let cursor = 0
  function uint(n) {
    check(n <= 8 && cursor + n <= bytes.length)
    let result = 0
    for (let i = 0; i < n; i++) result = 256 * result + bytes[cursor++]
    check(Number.isSafeInteger(result))
    return result
  }

  const version = uint(1)
  check(version <= 2, 'unsupported')
  cursor += 3
  const sizes = uint(1)
  const extra = uint(1)
  const count = uint(version === 2 ? 4 : 2)
  check(count <= 16384, 'limit')
  const result = new Map()
  let total = 0
  for (let i = 0; i < count; i++) {
    const id = uint(version === 2 ? 4 : 2)
    const method = version ? uint(2) & 15 : 0
    const reference = uint(2)
    const base = uint(extra >> 4)
    const n = uint(2)
    check(n <= 4096, 'limit')
    const ranges = []
    if (wanted.has(id)) {
      check(!result.has(id) && n > 0)
      check(reference === 0 && (method === 0 || (method === 1 && idat)), 'unsupported')
      result.set(id, ranges)
    }
    for (let k = 0; k < n; k++) {
      if (version) uint(extra & 15)
      const offset = uint(sizes >> 4)
      const length = uint(sizes & 15)
      if (!wanted.has(id)) continue
      const start = (method === 1 ? idat.data : 0) + base + offset
      check(length > 0 && start + length <= (method === 1 ? idat.end : fileSize))
      total += length
      check(total <= 4 * 1024 * 1024, 'limit')
      ranges.push({ start, length })
    }
  }
  check(result.size === wanted.size)
  return result
}

export async function heifId(file, meta) {
  const parts = new Map()
  for await (const box of boxes(file, meta.data + 4, meta.end)) {
    if (!['iinf', 'iloc', 'idat'].includes(box.type)) continue
    check(!parts.has(box.type))
    parts.set(box.type, box)
  }
  check(parts.has('iinf') && parts.has('iloc'))
  const items = await exifItems(file, parts.get('iinf'))
  if (!items.size) return null
  const table = locations(await payload(file, parts.get('iloc')), items, parts.get('idat'), file.size)
  const ids = []
  for (const ranges of table.values()) {
    const block = new Uint8Array(ranges.reduce((sum, r) => sum + r.length, 0))
    let pos = 0
    for (const { start, length } of ranges) {
      block.set(await file.read(start, length), pos)
      pos += length
    }
    // The 32-bit offset is relative to the end of the offset field itself.
    const tiff = 4 + view(block).getUint32(0)
    check(tiff < block.length)
    ids.push(exifId(block.subarray(tiff)))
  }
  return uniqueId(ids)
}
