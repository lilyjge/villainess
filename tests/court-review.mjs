// Offline review of both selected inputs and an originally unselected sample.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'

const directories = process.argv.slice(2)
if (!directories.length) directories.push('test-results/court/controls')
const browser = await chromium.launch({ channel: 'chromium' })
try {
  const page = await browser.newPage({ offline: true })
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('request', (r) => {
    if (!r.url().startsWith('file:')) errors.push('Network request')
  })
  for (const dir of directories) {
    const source = JSON.parse(await readFile(join(dir, 'timeline.json')))
    await page.goto(pathToFileURL(join(dir, 'review.html')).href)
    assert.equal(await page.locator('#trial option').count(), source.trials.length)
    for (const width of [1280, 375]) {
      await page.setViewportSize({ width, height: 940 })
      await page.selectOption('#trial', 'box-visible-red')
      await page.click('#match')
      assert.equal(await page.inputValue('#trial'), 'box-visible-green')
      assert.equal(await page.locator('#lanes .track').count(), 6)
      await page.locator('#lanes .track').nth(1).locator('button[title*="frame:"]').first().focus()
      await page.keyboard.press('Enter')
      await page.locator('#detail img').evaluate((i) => i.decode())
      await page.click('#close')
      await page.selectOption('#frame', 'frame:2')
      await page.locator('#detail img').evaluate((i) => i.decode())
      assert.equal(await page.textContent('#event'), 'frame:2')
      await page.click('#close')
      await page.click('#prev')
      await page.click('#next')
      await page.locator('#views img').evaluateAll((ims) => Promise.all(ims.map((i) => i.decode())))
      assert(await page.evaluate(() => document.body.scrollWidth <= innerWidth))
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.screenshot({ path: join(dir, 'review-' + width + '.png') })
    }
    for (const t of source.trials) {
      await page.selectOption('#trial', t.name)
      if (t.name === 'contact-timeout') {
        const last = t.calls.at(-1)
        assert(last.packet.images.length)
        assert.equal(last.choice, undefined)
        assert.equal(t.steps.at(-1).result.status, 'timeout')
        assert(!t.outputs.some((o) => o.ref === 'turn:2'))
      }
      assert.equal(await page.locator('#archive').getAttribute('href'), t.archive)
      const result = await page.evaluate(async () => {
        const list = []
        while (!document.querySelector('#prev').disabled) document.querySelector('#prev').click()
        for (;;) {
          const imgs = [...document.querySelectorAll('#views img')]
          await Promise.all(imgs.map((i) => i.decode()))
          list.push(imgs.map((i) => i.getAttribute('src')))
          const next = document.querySelector('#next')
          if (next.disabled) return list
          next.click()
        }
      })
      const frames = new Map(t.samples.map((s) => [s.frame, s.src]))
      assert.deepEqual(
        result,
        t.calls.map((c) => (c.packet?.images ?? []).map((i) => frames.get(i.frame))),
      )
    }
    console.log('Verified', source.trials.length, 'offline timelines, attachments and both widths.')
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
