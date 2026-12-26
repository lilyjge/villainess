// Optional browser checks for tests.turntaking_replay and tests.exchange_replay.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1240, height: 840 }, offline: true })
  page.setDefaultTimeout(8000)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (r.url().startsWith('http')) errors.push(r.url())
  })
  const show = async (file) => {
    await page.goto(pathToFileURL(resolve(file)).href)
    await page.waitForSelector('#seek')
    await page.click('#people button:first-child')
    await page.click('#inspect')
  }
  const seek = async (tick) => {
    await page.locator('#seek').evaluate((el, n) => {
      el.value = String(n)
      el.dispatchEvent(new Event('input'))
    }, tick)
    await page.waitForTimeout(220)
  }
  const shot = async (name) =>
    page.screenshot({ path: 'test-results/day/views/' + name + '.jpg', quality: 94 })
  await show(process.argv[2])
  await seek(141)
  assert.match(await page.innerText('#focus'), /Waiting for a pause/)
  assert.doesNotMatch(await page.innerText('#voices'), /I see/)
  await shot('pending')
  await seek(142)
  assert.match(await page.innerText('#focus'), /Began after 1.7 s/)
  assert.match(await page.innerText('#voices'), /I see/)
  await page.click('#log')
  const reply = page.locator('#entries [data-tick="142"]')
  assert.match(await reply.innerText(), /Waited 1.7 s/i)
  await reply.click()
  await page.waitForSelector('#earshot [data-delivery=words]')
  await shot('heard-after')
  await page.click('#closeLog')
  await page.click('#first')
  await page.keyboard.press('ArrowRight')
  await seek(149)
  assert.doesNotMatch(await page.innerText('#voices'), /Visitor/)
  await seek(150)
  assert.match(await page.innerText('#voices'), /Visitor/)
  assert.doesNotMatch(await page.innerText('#voices'), /I see/)
  await show(process.argv[3])
  await seek(1e6)
  assert.match(await page.innerText('#focus'), /Same stretch of sound/)
  await shot('reply')
  if (process.argv[4]) {
    await show(process.argv[4])
    await page.keyboard.press('ArrowRight')
    await seek(175)
    assert.doesNotMatch(await page.innerText('#focus'), /Brief movement/)
    await seek(1e6)
    assert.match(await page.innerText('#focus'), /down and back · ahead/)
    await shot('brief-motion')
    await page.keyboard.press('ArrowLeft')
    assert.doesNotMatch(await page.innerText('#focus'), /Brief movement/)
    console.log('Verified the timing and owner of the observed movement.')
  }
  for (const [i, path] of process.argv.slice(5).entries()) {
    // Optional visible and screened pairs from tests.front_replay.
    await show(path)
    await page.keyboard.press('ArrowRight')
    await seek(175)
    assert.doesNotMatch(await page.innerText('#focus'), /Possibly facing me/)
    await seek(1e6)
    const noticed = /Possibly facing me · ahead/.test(await page.innerText('#focus'))
    assert.equal(noticed, i === 0)
    if (noticed) await shot('orientation')
  }
  console.log('Verified speech preparation, delayed captions, hearing and recall.')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
