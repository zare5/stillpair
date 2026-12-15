#!/usr/bin/env node
import { open, lstat, readdir } from 'node:fs/promises'
import { basename, dirname, join, relative, resolve, sep } from 'node:path'
import { parseArgs } from 'node:util'
import { failedFile, inspect } from './metadata.mjs'
import { analyze, toCSV } from './pairs.mjs'
import { scan, supported } from './scan.mjs'
import pkg from '../package.json' with { type: 'json' }

const help = `StillPair ${pkg.version}  ·  Check exported Apple Live Photos by embedded ID

  node stillpair.mjs [options] <folder or file> [more paths...]

  --all       Include matched pairs and unmarked files in the text report
  --json      Full JSON report with filenames and identifiers
  --csv       One row per file, including group number and status
  --summary   JSON counts only, without filenames or identifiers
  --check     Exit 1 if any group needs review (default 0)
  --help      Show this help
  --version   Print the version

Folders are scanned recursively. Symlinks and AppleDouble sidecars are skipped.
Use -- before paths starting with a dash. No source files are modified.
An empty scan, a path error or invalid arguments exit 2.`

function printable(value) {
  return value.replace(/[\p{Cc}\p{Cf}\u2028\u2029]/gu, c =>
    '\\u{' + c.codePointAt(0).toString(16) + '}')
}

async function enumerate(paths) {
  const seen = new Set()
  const items = []
  let skipped = 0

  async function visit(path, root, prefix, entry) {
    if (seen.has(path)) return
    seen.add(path)
    const stat = entry ?? await lstat(path)
    if (stat.isDirectory()) {
      for (const child of await readdir(path, { withFileTypes: true })) {
        await visit(join(path, child.name), root, prefix, child)
      }
    } else if (stat.isFile() && supported(basename(path))) {
      const display = prefix + (relative(root, path).split(sep).join('/') || basename(path))
      items.push({ path, display })
    } else {
      skipped++
    }
  }

  const inputs = [...new Set(paths.map(p => resolve(p)))]
  const roots = new Map()
  for (const path of inputs) {
    const info = await lstat(path)
    const root = info.isDirectory() ? path : dirname(path)
    if (!roots.has(root)) roots.set(root, roots.size + 1)
    const prefix = inputs.length > 1 ? `[${roots.get(root)}] ${basename(root) || 'root'}/` : ''
    await visit(path, root, prefix, info)
  }
  return { items, skipped }
}

async function inspectItem({ path, display }) {
  let handle
  try {
    handle = await open(path, 'r')
    const { size } = await handle.stat()
    return await inspect(display, {
      size,
      async read(position, length) {
        const bytes = new Uint8Array(length)
        let offset = 0
        while (offset < length) {
          const { bytesRead } = await handle.read(bytes, offset, length - offset, position + offset)
          if (!bytesRead) break
          offset += bytesRead
        }
        return bytes.subarray(0, offset)
      },
    })
  } catch {
    return failedFile(display)
  } finally {
    await handle?.close()
  }
}

function human({ summary: s, groups }, all) {
  const lines = [
    `StillPair   ${s.files} files   ${s.counts.paired} ID pairs   ${s.review} to review`,
    `${s.counts.unmarked} unmarked   ${s.skipped} skipped`,
  ]
  for (const group of groups) {
    if (!all && !group.review) continue
    const flags = group.flags.length ? '  (' + group.flags.join(', ') + ')' : ''
    lines.push('', group.status + flags)
    for (const f of group.files) {
      lines.push(`  ${printable(f.path)}  [${f.error ?? f.id ?? 'no ID'}]`)
    }
  }
  lines.push('', 'Results cover only the files scanned. An unmatched ID is a lead, not proof of loss.')
  return lines.join('\n') + '\n'
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: Object.fromEntries(['help', 'version', 'all', 'json', 'csv', 'summary', 'check']
      .map(key => [key, { type: 'boolean' }])),
  })
  if (values.help) return console.log(help)
  if (values.version) return console.log(pkg.version)
  if (!positionals.length) throw new Error('Choose a folder or file. See --help.')
  if ([values.all, values.json, values.csv, values.summary].filter(Boolean).length > 1) {
    throw new Error('Choose one output format. See --help.')
  }
  const { items, skipped } = await enumerate(positionals)
  if (!items.length) throw new Error('No supported files found. Try HEIC, HEIF, JPG, JPEG, MOV, MP4 or M4V.')
  const report = analyze(await scan(items, inspectItem), skipped)
  if (values.json || values.summary) {
    console.log(JSON.stringify(values.summary ? report.summary : report, null, 2))
  } else {
    process.stdout.write(values.csv ? toCSV(report) : human(report, values.all))
  }
  if (values.check && report.summary.review) process.exitCode = 1
}

main().catch(error => {
  console.error('StillPair: ' + printable(error.message))
  process.exitCode = 2
})
