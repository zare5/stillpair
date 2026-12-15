import { fileKind } from './metadata.mjs'

export function supported(path) {
  // Ignore the AppleDouble sidecars macOS writes to many external drives.
  return Boolean(fileKind(path)) && !/(^|\/)\._/.test(path)
}

/** Bound open file handles and in-flight reads, retaining input order. */
export async function scan(items, inspectItem, { signal, progress } = {}) {
  let next = 0
  let completed = 0
  const records = new Array(items.length)
  async function worker() {
    while (next < items.length) {
      signal?.throwIfAborted()
      const index = next++
      records[index] = await inspectItem(items[index])
      signal?.throwIfAborted()
      progress?.(++completed, items.length)
    }
  }
  await Promise.all(Array.from({ length: Math.min(items.length, 6) }, worker))
  return records
}
