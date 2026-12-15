import { failedFile, inspect } from '../src/metadata.mjs'
import { scan, supported } from '../src/scan.mjs'

function picked(files) {
  return Array.from(files, file => ({ path: file.webkitRelativePath || file.name, file }))
}

async function walkEntry(entry, parent, entries, signal) {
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
      for (const child of batch) await walkEntry(child, path + '/', entries, signal)
    }
  } else {
    throw new Error('Unsupported entry')
  }
}

async function walkHandle(handle, parent, entries, signal) {
  signal.throwIfAborted()
  const path = parent + handle.name
  if (handle.kind === 'file') {
    entries.push({ path, handle })
    return
  }
  for await (const child of handle.values()) {
    await walkHandle(child, path + '/', entries, signal)
  }
}

// Get all three references during the drop event, before the data store is
// protected. Chromium's legacy Entry API can fail on file:// with EncodingError.
async function dropRoot(item) {
  const file = item.getAsFile()
  const entry = item.webkitGetAsEntry?.()
  if (entry?.isFile && file) return { file }
  if (item.getAsFileSystemHandle) {
    try {
      const handle = await item.getAsFileSystemHandle()
      if (handle) return { handle, entry }
    } catch {
      // Some browsers expose the API but only provide the legacy entry.
    }
  }
  return entry ? { entry } : { file }
}

async function collect(source, signal) {
  if (!source.items) return picked(source)
  const items = Array.from(source.items).filter(item => item.kind === 'file')
  if (!items.length) return picked(source.files)
  const roots = await Promise.all(items.map(dropRoot))
  const entries = []
  for (const { file, handle, entry } of roots) {
    signal.throwIfAborted()
    if (file) {
      entries.push({ file, path: file.name })
    } else if (handle) {
      const start = entries.length
      try {
        await walkHandle(handle, '', entries, signal)
      } catch (error) {
        if (!entry || signal.aborted) throw error
        entries.length = start
        await walkEntry(entry, '', entries, signal)
      }
    } else if (entry) await walkEntry(entry, '', entries, signal)
    else throw new Error('Could not access dropped item')
  }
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
        file = item.handle
          ? await item.handle.getFile()
          : await new Promise((resolve, reject) => item.entry.file(resolve, reject))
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
