import { analyze, toCSV } from '../src/pairs.mjs'
import { runScan } from './files.mjs'
import { createReport } from './report.mjs'
import { sample } from './sample.mjs'
import { words } from './words.mjs'

const $ = id => document.getElementById(id)
const preferred = new URLSearchParams(location.search).get('lang') || navigator.language
let zh = /^zh/i.test(preferred)
let lang
let controller
let report
let example = false
let batch = 0
let noticeTimer
const table = createReport(copy)

function notify(text) {
  clearTimeout(noticeTimer)
  $('message').textContent = text
  $('message').hidden = false
  noticeTimer = setTimeout(() => { $('message').hidden = true }, 5500)
}

async function copy(value) {
  try {
    await navigator.clipboard.writeText(value)
    notify(lang.t('copied'))
  } catch {
    window.prompt('StillPair', value)
  }
}

function translate() {
  lang = words(zh)
  document.documentElement.lang = zh ? 'zh-CN' : 'en'
  document.title = lang.t('title')
  for (const node of document.querySelectorAll('[data-t]')) node.textContent = lang.t(node.dataset.t)
  $('guide').querySelector('button').setAttribute('aria-label', lang.t('close'))
  $('meter').setAttribute('aria-label', lang.t('scanning'))
  $('guide-body').replaceChildren()
  for (const [title, text] of lang.instructions) {
    const h = document.createElement('h3')
    const p = document.createElement('p')
    h.textContent = title
    p.textContent = text
    $('guide-body').append(h, p)
  }
  table.translate(lang)
  if (report) table.show(report, example, false)
}

function view(section, focus = true) {
  for (const id of ['start', 'progress', 'results']) $(id).hidden = section !== id
  $('language').disabled = section === 'progress'
  if (!focus) return
  window.scrollTo(0, 0)
  if (section === 'results') $('heading').focus()
  if (section === 'progress') $('cancel').focus()
  if (section === 'start') $('home').focus()
}

function reset() {
  controller?.abort()
  controller = report = null
  example = false
  batch = 0
  table.clear()
  $('message').hidden = true
  if (location.hash === '#demo') location.hash = ''
  view('start')
}

function showSample() {
  if (controller || report) return
  example = true
  report = sample()
  table.show(report, true)
  view('results')
}

async function inspectSelection(source) {
  if (controller) return
  const job = new AbortController()
  controller = job
  $('message').hidden = true
  $('progress-title').textContent = lang.t('listing')
  $('meter').removeAttribute('value')
  $('progress-text').textContent = ''
  view('progress')
  let last = 0
  const progress = (done, total) => {
    if (job.signal.aborted || (done && done !== total && performance.now() - last < 70)) return
    last = performance.now()
    $('progress-title').textContent = lang.t('scanning')
    $('meter').max = total || 1
    $('meter').value = done
    $('progress-text').textContent = done + ' / ' + total
  }
  try {
    const selection = await runScan(source, job.signal, progress, batch + 1)
    if (job.signal.aborted) return
    if (!selection.records.length) {
      notify(lang.t('noFiles'))
      return
    }
    const previous = report && !example ? report : null
    const records = previous ? previous.groups.flatMap(group => group.files) : []
    report = analyze(records.concat(selection.records), selection.skipped + (previous?.summary.skipped ?? 0))
    batch++
    example = false
    if (location.hash === '#demo') location.hash = ''
    table.show(report, false)
  } catch (error) {
    if (!job.signal.aborted) notify(lang.t('failure'))
  } finally {
    if (controller === job) {
      controller = null
      view(report ? 'results' : 'start')
    }
  }
}

function download(extension) {
  const csv = extension === 'csv'
  const data = csv ? '\ufeff' + toCSV(report) : JSON.stringify(report, null, 2) + '\n'
  const blob = new Blob([data], { type: csv ? 'text/csv;charset=utf-8' : 'application/json' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(blob)
  link.download = 'stillpair' + (example ? '-example.' : '.') + extension
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

for (const name of ['files', 'folder']) {
  const input = $(name)
  for (const button of document.querySelectorAll(`[data-pick="${name}"]`)) {
    button.hidden = name === 'folder' && !('webkitdirectory' in input)
    button.onclick = () => input.click()
  }
  input.onchange = () => {
    if (input.files.length) inspectSelection(input.files)
    input.value = ''
  }
}

const fileDrag = e => e.dataTransfer.types.includes('Files')
document.addEventListener('dragover', e => {
  if (!fileDrag(e)) return
  e.preventDefault()
  if (!controller && !$('guide').open) $('drag').hidden = false
})
document.addEventListener('dragleave', e => {
  if (!e.relatedTarget) $('drag').hidden = true
})
document.addEventListener('drop', e => {
  if (!fileDrag(e)) return
  e.preventDefault()
  $('drag').hidden = true
  if (!controller && !$('guide').open) inspectSelection(e.dataTransfer)
})

const menus = [$('add'), $('export')]
function closeMenus(event) {
  for (const menu of menus) {
    if (!event || !menu.querySelector('summary').contains(event.target)) menu.open = false
  }
}
document.addEventListener('click', closeMenus)
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus() })
for (const button of document.querySelectorAll('[data-help]')) {
  button.onclick = () => $('guide').showModal()
}
$('guide').onclick = e => { if (e.target === $('guide')) $('guide').close() }
$('home').onclick = $('reset').onclick = reset
$('language').onclick = () => { zh = !zh; translate() }
$('cancel').onclick = () => {
  controller?.abort()
  controller = null
  view(report ? 'results' : 'start')
}
$('csv').onclick = () => download('csv')
$('json').onclick = () => download('json')
$('summary').onclick = () => copy(JSON.stringify(report.summary, null, 2))
$('demo').onclick = event => {
  event.preventDefault()
  showSample()
}
translate()
if (location.hash === '#demo') showSample()
