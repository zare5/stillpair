/** Small, bounded reads shared by browser Files and Node FileHandles. */
export class MetadataError extends Error {}

export function check(condition, reason = 'malformed') {
  if (!condition) throw new MetadataError(reason)
}

export function view(bytes) {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
}

export function text(bytes, start, length) {
  check(start >= 0 && start + length <= bytes.length)
  return String.fromCharCode(...bytes.subarray(start, start + length))
}

export function identifier(value) {
  const id = value.replace(/\0+$/, '').trim().toUpperCase()
  check(/^[0-9A-F]{8}(-[0-9A-F]{4}){3}-[0-9A-F]{12}$/.test(id) && /[1-9A-F]/.test(id), 'invalid-id')
  return id
}

export function uniqueId(ids) {
  const values = new Set(ids.filter(Boolean))
  check(values.size <= 1, 'conflicting-ids')
  return values.values().next().value ?? null
}

// A small read-ahead cache avoids one filesystem call per TIFF entry or box.
// The total budget includes all read-ahead, even when a file has thousands of boxes.
export function reader(source) {
  const { size } = source
  check(Number.isSafeInteger(size) && size >= 0, 'read-error')
  let budget = 16 * 1024 * 1024
  let steps = 32768
  let cache = new Uint8Array()
  let base = 0
  async function read(start, length) {
    check(--steps >= 0, 'limit')
    check(Number.isSafeInteger(start) && start >= 0 && Number.isSafeInteger(length) &&
      length >= 0 && start + length <= size)
    if (start < base || start + length > base + cache.length) {
      const count = Math.min(size - start, Math.max(length, 16384))
      budget -= count
      check(budget >= 0, 'limit')
      cache = await source.read(start, count)
      check(cache.length === count, 'read-error')
      base = start
    }
    return cache.subarray(start - base, start - base + length)
  }
  return { size, read }
}

// ISO BMFF and QuickTime boxes. A zero size extends to the end of the parent.
// No payload (notably mdat, the movie itself) is loaded just to walk the tree.
export async function* boxes(file, start, end) {
  check(start <= end && end <= file.size)
  while (start < end) {
    check(end - start >= 8)
    const head = await file.read(start, 8)
    const type = text(head, 4, 4)
    let size = view(head).getUint32(0)
    let data = start + 8
    if (size === 1) {
      check(end - data >= 8)
      size = Number(view(await file.read(data, 8)).getBigUint64(0))
      data += 8
    } else if (size === 0) {
      size = end - start
    }
    check(size >= data - start && size <= end - start)
    yield { type, index: view(head).getUint32(4), data, end: start + size }
    start += size
  }
}

export async function payload(file, box, max = 1024 * 1024) {
  const length = box.end - box.data
  check(length <= max, 'limit')
  return file.read(box.data, length)
}
