import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { trials, hz } from '../src/bench/fixture.ts'
const out = 'test-results/bench/'
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  const errors = []
  page.on('pageerror', (e) => {
    console.error(e.message.slice(0, 300))
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 300))
      errors.push(m.text())
    }
  })
  const url = pathToFileURL(out + 'review.html').href
  page.on('request', (r) => {
    if (r.url() !== url && !r.url().startsWith('blob:') && !r.url().startsWith('data:'))
      errors.push(r.url())
  })
  await page.context().setOffline(true)
  await page.goto(url)
  await page.waitForSelector('body[data-ready=true]', { timeout: 10000 })
  const select = (id, value) => page.selectOption('#' + id, { label: value })
  const show = (i) => page.evaluate((n) => window.bench.show(n), i)
  const snap = (name) => page.screenshot({ path: out + name + '.png', fullPage: true })
  const { measurements } = JSON.parse(await readFile(out + 'results.json', 'utf8'))
  for (const steps of [12, 24]) {
    await select('rate', steps * hz + ' Hz')
    for (const t of trials) {
      await select('trial', t.name)
      await show(steps * 34)
      if (steps === 12) await snap(t.name)
      const expected = measurements.filter((m) => m.trial === t.name && m.hz === steps * hz)
      const actual = await page.evaluate(() => window.bench.results())
      assert.equal(actual.length, expected.length)
      actual.forEach((row, i) => {
        for (const [key, value] of Object.entries(row)) {
          const ref = expected[i][key]
          if (typeof value === 'number')
            assert(Math.abs(value - ref) < 1e-6, t.name + ' ' + key + ' ' + value + ' vs ' + ref)
          else assert.deepEqual(value, ref)
        }
      })
    }
  }
  await select('trial', 'Centre')
  await page.click('#metrics summary')
  assert((await page.locator('table').innerText()).includes('Motor work'))
  await page.click('footer summary')
  await page.fill('#kg', '3.8')
  await page.check('#mobile')
  await page.click('form button')
  assert.equal(await page.locator('article').count(), 2)
  await select('view', 'Plan')
  await select('pair', 'Reaction')
  await page.click('#next')
  assert.equal(await page.inputValue('#seek'), '24')
  await page.click('#play')
  await page.waitForFunction(() => Number(document.querySelector('#seek').value) > 60)
  await page.click('#play')
  await page.click('#back')
  const file = page.waitForEvent('download')
  await page.click('#csv')
  const csv = await readFile(await (await file).path(), 'utf8')
  assert.equal(csv.split('\n').length, 1 + 2 * 2881)
  const columns = csv.split('\n', 1)[0].split(',').length
  assert(csv.split('\n').every((line) => line.split(',').length === columns))
  await page.setViewportSize({ width: 390, height: 844 })
  await snap('mobile')
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  console.log(
    'Offline viewer matched both headless rates, custom load, playback, CSV and phone layout',
  )
} finally {
  await browser.close()
}
