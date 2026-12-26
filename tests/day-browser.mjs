import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdir } from 'node:fs/promises'
const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    offline: true,
  })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => {
    errors.push(e.message)
    console.error(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.error(m.text().slice(0, 300))
  })
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  const click = (s) => page.locator(s).click({ timeout: 3500 })
  const shot = async (name) => {
    await page.waitForTimeout(600)
    await page.screenshot({ path: dir + '/' + name + '.jpg', quality: 92 })
  }
  const ready = async (path) => {
    await page.goto(pathToFileURL(resolve(path)).href)
    await page.waitForSelector('main:not([hidden])', { timeout: 15000 })
    await page.waitForFunction(() => document.querySelector('#clock').value !== '00:00', null, {
      timeout: 6000,
    })
    await click('#play')
  }
  await ready('dist/Court.html')
  await shot('court')
  await click('[data-shot=estate]')
  await page.waitForTimeout(550)
  await shot('estate')
  await click('[data-shot=figure]')
  await shot('follow')
  await click('[data-shot=portrait]')
  await shot('face')
  await click('#people button:nth-child(2)')
  await click('#inspect')
  await shot('eyes')
  assert.match(await page.locator('#eye').getAttribute('src'), /^data:image\/png/)
  await click('#setup')
  await shot('settings')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('phone')
  await page.setViewportSize({ width: 1440, height: 900 })
  if (process.argv[2]) {
    await ready(process.argv[2])
    const seek = (t) =>
      page.locator('#seek').evaluate((el, t) => {
        el.value = t
        el.dispatchEvent(new Event('input'))
      }, t)
    await click('#people button:nth-child(2)')
    await click('#inspect')
    await seek(1100)
    await shot('replay')
    const carrying = await page.locator('#hands').innerText()
    await seek(2800)
    await shot('delivered')
    await seek(1100)
    await page.waitForTimeout(100)
    assert.equal(await page.locator('#hands').innerText(), carrying)
    await click('#local')
    assert.equal(await page.locator('#seek').isVisible(), false)
  }
  assert.deepEqual(errors, [])
  console.log('Day viewer checked offline.')
} finally {
  await browser.close()
}
