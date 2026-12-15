import { boxes, check, identifier, MetadataError, payload, reader, text, uniqueId, view } from './binary.mjs'
import { jpegId } from './exif.mjs'
import { heifId } from './heif.mjs'

const CONTENT_KEY = 'com.apple.quicktime.content.identifier'

function keyNumbers(bytes) {
  const data = view(bytes)
  const count = data.getUint32(4)
  const numbers = new Set()
  let pos = 8
  for (let i = 1; i <= count; i++) {
    const length = data.getUint32(pos)
    check(length >= 8 && length <= bytes.length - pos)
    if (length === 8 + CONTENT_KEY.length && text(bytes, pos + 4, 4) === 'mdta' &&
        text(bytes, pos + 8, length - 8) === CONTENT_KEY) numbers.add(i)
    pos += length
  }
  return numbers
}

// The keys table is one-based. The item number, not the order of the values
// in ilst, determines which string belongs to the Live Photo.
async function movieMeta(file, meta) {
  check(meta.end - meta.data >= 4)
  const first = view(await file.read(meta.data, 4)).getUint32(0)
  // ISO meta has a version/flags prefix, classic QuickTime meta does not.
  const start = meta.data + (first === 0 ? 4 : 0)
  let numbers
  const lists = []
  for await (const child of boxes(file, start, meta.end)) {
    if (child.type === 'keys') {
      check(!numbers)
      numbers = keyNumbers(await payload(file, child))
    } else if (child.type === 'ilst') lists.push(child)
  }
  if (!numbers?.size) return null
  const ids = []
  for (const list of lists) {
    for await (const item of boxes(file, list.data, list.end)) {
      if (!numbers.has(item.index)) continue
      for await (const atom of boxes(file, item.data, item.end)) {
        if (atom.type !== 'data') continue
        const bytes = await payload(file, atom, 256)
        check(bytes.length > 8, 'invalid-id')
        const type = view(bytes).getUint32(0) & 0xffffff
        check(type === 1 || type === 2, 'unsupported')
        const value = new TextDecoder(type === 1 ? 'utf-8' : 'utf-16be').decode(bytes.subarray(8))
        ids.push(identifier(value))
      }
    }
  }
  return uniqueId(ids)
}

async function movieId(file, movie, metas) {
  for await (const child of boxes(file, movie.data, movie.end)) {
    if (child.type === 'meta') metas.push(child)
    if (child.type !== 'udta') continue
    for await (const atom of boxes(file, child.data, child.end)) {
      if (atom.type === 'meta') metas.push(atom)
    }
  }
  const ids = []
  for (const meta of metas) ids.push(await movieMeta(file, meta))
  return uniqueId(ids)
}

function stillBrand(bytes) {
  check(bytes.length >= 8 && bytes.length % 4 === 0)
  for (let i = 0; i < bytes.length; i += 4) {
    if (i !== 4 && /^(he[iv][cxsm]|mif1|msf1)$/.test(text(bytes, i, 4))) return true
  }
  return false
}

export function fileKind(path) {
  if (/\.(heic|heif|jpe?g)$/i.test(path)) return 'photo'
  if (/\.(mov|mp4|m4v)$/i.test(path)) return 'video'
  return null
}

async function parse(file) {
  const head = await file.read(0, 2)
  if (head[0] === 0xff && head[1] === 0xd8) {
    return { kind: 'photo', format: 'JPEG', id: await jpegId(file) }
  }
  let movie
  let still = false
  const metas = []
  for await (const box of boxes(file, 0, file.size)) {
    if (box.type === 'ftyp') still = stillBrand(await payload(file, box, 4096))
    if (box.type === 'meta') metas.push(box)
    if (box.type === 'moov') {
      check(!movie)
      movie = box
    }
  }
  if (still && metas.length) {
    check(metas.length === 1)
    return { kind: 'photo', format: 'HEIF', id: await heifId(file, metas[0]) }
  }
  check(movie, 'unsupported')
  return { kind: 'video', format: 'QuickTime', id: await movieId(file, movie, metas) }
}

/** Return only pairing evidence. No EXIF dates, GPS or image data leave the parser. */
export async function inspect(path, source) {
  try {
    const record = await parse(reader(source))
    return { path, ...record, wrongKind: record.kind !== fileKind(path) }
  } catch (error) {
    if (error.name === 'AbortError') throw error
    const code = error instanceof MetadataError ? error.message :
      error instanceof RangeError ? 'malformed' : 'read-error'
    return failedFile(path, code)
  }
}

export function failedFile(path, error = 'read-error') {
  return { path, kind: fileKind(path), format: null, id: null, error }
}
