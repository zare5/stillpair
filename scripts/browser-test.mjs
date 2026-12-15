import { chromium, firefox, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { A, B, heif, jpeg, movie } from '../test/fixtures.mjs'

const engines = { chromium, firefox, webkit }
const url = pathToFileURL(resolve('dist/stillpair.html')).href
const upload = (name, buffer) => ({ name, buffer, mimeType: 'application/octet-stream' })

async function fits(page, selector) {
  const box = await page.locator(selector).boundingBox()
  assert.ok(box && box.x >= 0 && box.x + box.width <= page.viewportSize().width, selector + ' overflow')
}

async function exportFile(page, kind) {
  await page.click('#export summary')
  await fits(page, '#export .popover')
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#' + kind)])
  return readFile(await download.path(), 'utf8')
}

// Exercise the real Chromium drag data store from a file:// origin. Setting
// an input's FileList cannot reproduce the legacy Entry API's EncodingError.
async function testDrop(page) {
  const root = await mkdtemp(join(tmpdir(), 'stillpair-drop-'))
  const session = await page.context().newCDPSession(page)
  const photo = join(root, '山.heic')
  const film = join(root, 'clips', 'sunset.mov')
  try {
    await mkdir(join(root, 'clips'))
    await writeFile(photo, heif(A))
    await writeFile(film, movie(A))
    await Promise.all(Array.from({ length: 105 }, (_, i) => writeFile(join(root, i + '.jpg'), jpeg())))
    for (const files of [[root], [photo, film]]) {
      await page.click('#reset')
      for (const type of ['dragEnter', 'dragOver', 'drop']) {
        await session.send('Input.dispatchDragEvent', {
          type, x: 340, y: 420, data: { files, items: [], dragOperationsMask: 1 },
        })
      }
      await page.locator('#rows .paired').waitFor()
      const { summary, groups } = JSON.parse(await exportFile(page, 'json'))
      assert.equal(summary.files, files.length === 1 ? 107 : 2)
      assert.equal(summary.review, 0)
      assert.equal(summary.counts.paired, 1)
      if (files.length === 1) assert.match(groups[0].files[1].path, /clips\/sunset\.mov$/)
    }
  } finally {
    await session.detach()
    await rm(root, { recursive: true, force: true })
  }
}

async function test(browser) {
  const page = await browser.newPage({ locale: 'en-US', viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(8000)
  const issues = []
  page.on('pageerror', e => issues.push(e.message))
  page.on('console', msg => { if (msg.type() === 'error') issues.push(msg.text()) })
  page.on('request', req => { if (/^https?:/i.test(req.url())) issues.push(req.url()) })
  await page.goto(url)
  await page.click('#demo')
  assert.equal(await page.locator('.row').count(), 9)
  await page.click('#export summary')
  await fits(page, '#export .popover')
  await page.keyboard.press('Escape')
  await page.click('[data-key="matches"]')
  assert.equal(await page.locator('.row').count(), 2)
  await page.fill('#search', 'sunset')
  await page.locator('.row summary').click()
  await page.locator('.record').first().waitFor()
  assert.match(await page.locator('.explain').innerText(), /Coast\/IMG_4812.HEIC/)
  await page.click('#language')
  assert.equal(await page.locator('html').getAttribute('lang'), 'zh-CN')
  await page.click('#reset')
  await page.locator('footer [data-help]').click()
  await page.locator('dialog button').click()
  assert.equal(await page.locator('dialog').isVisible(), false)

  await page.setInputFiles('#files', [
    upload('Trip.heic', heif(A, { split: true })),
    upload('Dog.jpg', jpeg(A, { tag: 21 })),
    upload('notes.txt', Buffer.from('ignored')),
  ])
  await page.locator('#results').waitFor()
  assert.equal(await page.locator('#rows .missing-video').count(), 1)
  await page.click('#add summary')
  await fits(page, '#add .popover')
  await page.keyboard.press('Escape')
  await page.setInputFiles('#files', [
    upload('Sunset.MOV', movie(A)),
    upload('=sum(1).jpg', jpeg(B)),
    upload('empty.mp4', Buffer.alloc(0)),
  ])
  await page.locator('#rows .paired').waitFor()
  assert.equal(await page.locator('#rows .unreadable').count(), 1)
  const json = JSON.parse(await exportFile(page, 'json'))
  assert.deepEqual([json.summary.files, json.summary.skipped, json.summary.review], [5, 1, 2])
  assert.equal(json.groups.find(g => g.status === 'paired').files[1].path, 'Sunset.MOV')
  assert.match(await exportFile(page, 'csv'), /"'=sum\(1\)\.jpg"/)

  await page.setViewportSize({ width: 320, height: 700 })
  await page.click('#language')
  await page.selectOption('#filter', 'paired')
  assert.equal(await page.locator('#rows .row').count(), 1)
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await page.click('#reset')
  assert.equal(await page.locator('#rows .row').count(), 0)

  await page.setViewportSize({ width: 1240, height: 820 })
  await page.setInputFiles('#files', Array.from({ length: 51 }, (_, i) => upload(i + '.jpg', jpeg())))
  await page.locator('#next').click()
  assert.equal(await page.locator('#rows .row').count(), 11)
  const json2 = JSON.parse(await exportFile(page, 'json'))
  assert.equal(json2.summary.files, 51)
  assert.equal(json2.summary.review, 0)
  if (browser.browserType() === chromium) await testDrop(page)
  assert.deepEqual(issues, [])
}

for (const name of (process.env.BROWSERS || 'chromium').split(',')) {
  const browser = await engines[name].launch()
  try {
    await test(browser)
    console.log(name + ' passed offline HTML checks')
  } finally {
    await browser.close()
  }
}
