export const statuses = [
  'conflict', 'missing-video', 'missing-photo', 'multiple',
  'name-only', 'unreadable', 'paired', 'unmarked',
]

function splitPath(path) {
  const slash = path.lastIndexOf('/')
  return {
    dir: path.slice(0, slash + 1),
    stem: path.slice(slash + 1, path.lastIndexOf('.')).toLowerCase(),
  }
}

function append(map, key, value) {
  if (!map.has(key)) map.set(key, [])
  map.get(key).push(value)
}

function idStatus(files) {
  if (files.length === 1) return files[0].kind === 'photo' ? 'missing-video' : 'missing-photo'
  if (files.length === 2 && files[0].kind !== files[1].kind) return 'paired'
  return 'multiple'
}

function compare(a, b) {
  if (a.kind !== b.kind) return a.kind === 'photo' ? -1 : 1
  return a.path < b.path ? -1 : a.path > b.path ? 1 : 0
}

/** Each supported file belongs to exactly one result. Never break an ID
 * group to make a tidier filename match, or pick a winner among copies. */
export function analyze(records, skipped = 0) {
  const byId = new Map()
  const byName = new Map()
  const assigned = new Set()
  const clashes = new Set()
  const groups = []
  const counts = Object.fromEntries(statuses.map(status => [status, 0]))

  function add(status, files) {
    files.sort(compare)
    const flags = []
    if (files.some(f => f.wrongKind)) flags.push('wrong-kind')
    if (status !== 'conflict' && files.some(f => clashes.has(f))) flags.push('name-clash')
    if (status === 'paired') {
      const [a, b] = files.map(f => splitPath(f.path))
      if (a.stem !== b.stem) flags.push('renamed')
      if (a.dir !== b.dir || files[0].batch !== files[1].batch) flags.push('separate')
    }
    const review = !['paired', 'unmarked'].includes(status) ||
      flags.includes('wrong-kind') || flags.includes('name-clash')
    counts[status]++
    groups.push({ status, review, flags, files })
    for (const file of files) assigned.add(file)
  }

  for (const file of records) {
    if (file.error) {
      add('unreadable', [file])
      continue
    }
    if (file.id) append(byId, file.id, file)
    const { dir, stem } = splitPath(file.path)
    if (stem) append(byName, (file.batch ?? '') + '\0' + dir + stem, file)
  }

  for (const files of byName.values()) {
    if (files.length < 2) continue
    // A basename can be reused even when both real partners exist elsewhere.
    const photoIds = new Set()
    const videoIds = new Set()
    for (const f of files) {
      if (f.id) (f.kind === 'photo' ? photoIds : videoIds).add(f.id)
    }
    for (const f of files) {
      const other = f.kind === 'photo' ? videoIds : photoIds
      if (f.id && other.size && (other.size > 1 || !other.has(f.id))) clashes.add(f)
    }
    if (files.length !== 2 || files[0].kind === files[1].kind) continue
    if (files.some(f => f.id && byId.get(f.id).length > 1)) continue
    add(files.every(f => f.id) ? 'conflict' : 'name-only', files)
  }

  for (const files of byId.values()) {
    if (!assigned.has(files[0])) add(idStatus(files), files)
  }
  for (const file of records) {
    if (!assigned.has(file)) add('unmarked', [file])
  }

  groups.sort((a, b) => Number(b.review) - Number(a.review) ||
    statuses.indexOf(a.status) - statuses.indexOf(b.status) || compare(a.files[0], b.files[0]))
  const summary = {
    files: records.length, skipped, groups: groups.length,
    review: groups.filter(g => g.review).length, counts,
  }
  return { version: 1, summary, groups }
}

function cell(value) {
  // Quoting alone does not prevent spreadsheet programs interpreting filenames.
  const s = String(value ?? '')
  const guarded = /^[\s\u0000-\u001f]*[=+\-@＝＋－＠]|^[\t\r\n]/u.test(s) ? "'" + s : s
  return '"' + guarded.replaceAll('"', '""') + '"'
}

export function toCSV(report) {
  const rows = ['group,status,review,flags,kind,path,id,format,error']
  report.groups.forEach(({ status, review, flags, files }, index) => {
    for (const f of files) {
      rows.push([index + 1, status, review, flags.join(' '), f.kind, f.path, f.id, f.format, f.error]
        .map(cell).join(','))
    }
  })
  return rows.join('\r\n') + '\r\n'
}
