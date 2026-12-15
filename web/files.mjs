import { failedFile, inspect } from '../src/metadata.mjs'
import { scan, supported } from '../src/scan.mjs'

function picked(files) {
  return Array.from(files, file => ({ path: file.webkitRelativePath || file.name, file }))
}

async function walk(entry, parent, entries, signal) {
  signal.throwIfAborted()
  const path = parent + entry.name
  if (entry.isFile) {
    entries.push({ path, entry })
  } else if (entry.isDirectory) {
    const reader = entry.createReader()
    // Chromium returns at most 100 entries per readEntries call.
    while (true) {
      signal.throwIfAborted()
      const batch = await new Promise((resolve, reject) => reader.readEntries(resolve, reject))
      if (!batch.length) break
      for (const child of batch) await walk(child, path + '/', entries, signal)
    }
  } else {
    throw new Error('Unsupported entry')
  }
}

async function collect(source, signal) {
  if (!source.items) return picked(source)
  // Retain entries while the drop event still has permission to access them.
  const items = Array.from(source.items).filter(item => item.kind === 'file')
  if (!items.length || !items[0].webkitGetAsEntry) return picked(source.files)
  const roots = items.map(item => item.webkitGetAsEntry())
  const entries = []
  for (const root of roots) await walk(root, '', entries, signal)
  return entries
}

export async function runScan(source, signal, progress, batch) {
  const entries = await collect(source, signal)
  const items = entries.filter(item => supported(item.path))
  progress(0, items.length)
  const records = await scan(items, async item => {
    let file = item.file
    if (!file) {
      try {
        file = await new Promise((resolve, reject) => item.entry.file(resolve, reject))
      } catch {
        return { batch, ...failedFile(item.path) }
      }
    }
    const result = await inspect(item.path, {
      size: file.size,
      async read(start, length) {
        signal.throwIfAborted()
        const buffer = await file.slice(start, start + length).arrayBuffer()
        return new Uint8Array(buffer)
      },
    })
    return { batch, ...result }
  }, { signal, progress })
  return { records, skipped: entries.length - items.length }
}
