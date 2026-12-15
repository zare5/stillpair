import { statuses } from '../src/pairs.mjs'

const $ = id => document.getElementById(id)
const pageSize = 40
const symbols = {
  paired: 'check', conflict: 'alert', multiple: 'copy', 'missing-video': 'alert',
  'missing-photo': 'alert', 'name-only': 'link', unmarked: 'dash', unreadable: 'alert',
}

function el(tag, className, ...children) {
  const node = document.createElement(tag)
  node.className = className
  // Appending strings as text nodes keeps paths and identifiers inert.
  node.append(...children)
  return node
}

function icon(name) {
  const ns = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(ns, 'svg')
  svg.setAttribute('aria-hidden', 'true')
  svg.classList.add('icon')
  const use = document.createElementNS(ns, 'use')
  use.setAttribute('href', '#i-' + name)
  svg.append(use)
  return svg
}

const short = id => id.slice(0, 6) + '…' + id.slice(-4)
const leaf = path => path.slice(path.lastIndexOf('/') + 1)

export function createReport(copy) {
  const search = $('search')
  const filter = $('filter')
  let report
  let lang
  let tab = 'all'
  let page = 0
  let filtered = []

  function badge(status) {
    return el('span', 'badge ' + status, icon(symbols[status]), lang.t(status))
  }

  function fileCell(files, kind) {
    const matching = files.filter(f => f.kind === kind)
    if (!matching.length) return el('span', 'file absent', '—')
    const first = matching[0]
    const name = el('bdi', 'name', leaf(first.path))
    name.title = first.path
    const cell = el('span', 'file', icon(kind === 'photo' ? 'image' : 'movie'), name)
    if (matching.length > 1) cell.append(el('small', 'extra', '+' + (matching.length - 1)))
    return cell
  }

  function expand(group) {
    const { t, hint } = lang
    const detail = el('div', 'explain', el('p', '', hint(group.status)))
    for (const flag of group.flags) {
      if (flag === 'name-clash' || flag === 'wrong-kind') detail.append(el('p', 'warning', hint(flag)))
    }
    for (const f of group.files.slice(0, 100)) {
      const line = el('div', 'record',
        el('span', 'type', f.format ?? t(f.kind)), el('bdi', 'path', f.path))
      if (f.id) {
        const button = el('button', 'identifier', f.id, icon('copy'))
        button.title = t('copy')
        button.setAttribute('aria-label', t('copy') + ' ' + f.id)
        button.onclick = () => copy(f.id)
        line.append(button)
      } else line.append(el('span', 'record-note', t(f.error ?? 'noId')))
      detail.append(line)
    }
    if (group.files.length > 100) detail.append(el('small', '', lang.more(group.files.length - 100)))
    return detail
  }

  function row(group) {
    const { t } = lang
    const id = group.files.find(f => f.id)?.id
    const label = group.status === 'conflict' ? t('twoIds') : id ? short(id) : '—'
    const status = el('span', 'status', badge(group.status))
    const flag = group.flags[0]
    if (flag) status.append(el('small', group.review ? 'warning' : '', t(flag)))
    const summary = el('summary', 'grid', status, fileCell(group.files, 'photo'),
      fileCell(group.files, 'video'), el('span', 'short-id', label), icon('chevron'))
    const details = el('details', 'row', summary)
    details.ontoggle = () => {
      if (details.open && details.children.length === 1) details.append(expand(group))
    }
    return details
  }

  function examples() {
    const items = [
      ['paired', 'IMG_4812.HEIC', 'Sunset.MOV'],
      ['conflict', 'IMG_2068.JPG', 'IMG_2068.MOV'],
      ['missing-video', 'IMG_4820.HEIC', null],
    ]
    $('examples').replaceChildren(...items.map(([status, photo, video]) =>
      el('div', 'example', badge(status),
        el('span', 'example-file', icon('image'), photo),
        el('span', 'example-file' + (video ? '' : ' absent'), icon('movie'), video ?? lang.t('notFound')))))
  }

  function renderPage() {
    const from = page * pageSize
    const slice = filtered.slice(from, from + pageSize)
    $('rows').replaceChildren(...(slice.length ? slice.map(row) : [el('p', 'empty', lang.t('noRows'))]))
    $('prev').disabled = page === 0
    $('next').disabled = from + pageSize >= filtered.length
    $('prev').hidden = $('next').hidden = filtered.length <= pageSize
    $('page-label').textContent = lang.pages(filtered.length ? from + 1 : 0, from + slice.length, filtered.length)
  }

  function update() {
    page = 0
    const query = search.value.trim().toLowerCase()
    filtered = report.groups.filter(group => {
      if (tab === 'review' && !group.review) return false
      if (tab === 'matches' && group.status !== 'paired') return false
      if (tab === 'others' && group.status !== 'unmarked') return false
      if (filter.value && group.status !== filter.value) return false
      return !query || group.files.some(f => f.path.toLowerCase().includes(query) || f.id?.toLowerCase().includes(query))
    })
    renderPage()
  }

  function activate(key) {
    tab = key
    for (const button of $('tabs').children) button.setAttribute('aria-pressed', String(button.dataset.key === key))
  }

  function show(data, example, reset = true) {
    report = data
    const { t } = lang
    $('sample').hidden = !example
    $('add').hidden = example
    $('reset').querySelector('span').textContent = t(example ? 'own' : 'reset')
    $('totals').textContent = lang.totals(report.summary)
    search.placeholder = t('query')
    search.setAttribute('aria-label', t('query'))
    filter.setAttribute('aria-label', t('filter'))
    const counts = report.summary.counts
    const previous = filter.value
    filter.replaceChildren(new Option(t('filter'), ''), ...statuses.filter(key => counts[key])
      .map(key => new Option(t(key) + ' (' + counts[key] + ')', key)))
    if (reset) {
      tab = 'all'
      search.value = ''
    } else filter.value = previous
    const options = { all: report.summary.groups, review: report.summary.review,
      matches: counts.paired, others: counts.unmarked }
    $('tabs').replaceChildren(...Object.entries(options).map(([key, count]) => {
      const button = el('button', 'tab', el('span', '', t(key)), el('strong', '', String(count)))
      button.dataset.key = key
      button.onclick = () => {
        filter.value = ''
        activate(key)
        update()
      }
      return button
    }))
    activate(tab)
    update()
  }

  search.oninput = () => update()
  filter.onchange = () => { activate('all'); update() }
  for (const [id, step] of [['prev', -1], ['next', 1]]) {
    $(id).onclick = () => {
      page += step
      renderPage()
      document.querySelector('.sheet').scrollIntoView({ block: 'start' })
    }
  }
  return {
    show,
    translate(value) { lang = value; examples() },
    clear() {
      report = null
      filtered = []
      search.value = ''
      $('rows').replaceChildren()
    },
  }
}
