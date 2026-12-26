// Check the real audio graph in a muted browser. Only physical noise
// should reach it, and the same offline file must work without any HTTP.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--mute-audio', '--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  for (const file of ['dist/Court.html', ...process.argv.slice(2)]) {
    const page = await browser.newPage({ offline: true, viewport: { width: 1440, height: 900 } })
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('request', (r) => {
      if (r.url().startsWith('http')) errors.push(r.url())
    })
    await page.addInitScript(() => {
      const records = (window.pulses = [])
      const begin = AudioBufferSourceNode.prototype.start
      AudioBufferSourceNode.prototype.start = function (...args) {
        records.push({
          rate: this.buffer.sampleRate,
          channels: this.buffer.numberOfChannels,
          peak: Math.max(...this.buffer.getChannelData(0).map(Math.abs)),
          started: args[0],
        })
        return begin.apply(this, args)
      }
    })
    await page.goto(pathToFileURL(resolve(file)).href)
    await page.waitForSelector('main:not([hidden])')
    await page.waitForFunction(() => document.getElementById('clock').value !== '00:00')
    await page.keyboard.press('Space')
    const button = page.locator('#sound')
    const pressed = () => button.getAttribute('aria-pressed')
    const total = () => page.evaluate(() => window.pulses.length)
    assert.equal(await pressed(), 'false')
    assert.equal(await total(), 0)
    await page.keyboard.press('m')
    await page.waitForSelector('#sound[aria-pressed="true"] svg')
    assert.equal(await total(), 0)
    await page.keyboard.press('r')
    await page.waitForFunction(() => pulses.length >= 2, null, { timeout: 5500 })
    await page.keyboard.press('Space')
    const n = await total()
    const role = await button.getAttribute('aria-label')
    await page.keyboard.press('ArrowRight')
    assert.notEqual(await button.getAttribute('aria-label'), role)
    if (await page.isVisible('#timeline')) {
      await page.locator('#seek').evaluate((input) => {
        input.value = String(
          Math.round(Number(input.min) + (Number(input.max) - Number(input.min)) * 0.7),
        )
        input.dispatchEvent(new Event('input'))
      })
    }
    await page.waitForTimeout(300)
    assert.equal(await total(), n)
    await button.click()
    assert.equal(await pressed(), 'false')
    await page.keyboard.press('Space')
    await page.waitForTimeout(800)
    assert.equal(await total(), n)
    for (const width of [1440, 975, 768, 640, 465, 430, 390, 375, 360, 320]) {
      await page.setViewportSize({ width, height: 800 })
      const { left, right } = await page.locator('#dock').evaluate((el) => {
        const b = el.getBoundingClientRect()
        return { left: b.left, right: b.right }
      })
      if (left < 0 || right > width) errors.push({ width, left, right })
    }
    const data = await page.evaluate(() => window.pulses)
    assert(
      data.every(
        (e) =>
          e.rate === 24000 && e.channels === 2 && e.peak > 0 && e.peak < 0.99 && e.started >= 0,
      ),
    )
    console.log(file, n, role, errors)
    assert.deepEqual(errors, [])
    await page.close()
  }
} finally {
  await browser.close()
}
