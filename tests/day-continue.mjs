// Continue on the frame immediately preceding a recorded contact.
// Also accepts private offline copies of real sessions as extra arguments.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { recordRoutines } from '../src/day/capture.ts'
import { entries } from '../src/day/journal.ts'
import { Replay } from '../src/day/tape.ts'

const dir = 'test-results/day/views'
await mkdir(dir, { recursive: true })
const browser = await chromium.launch({
  channel: 'chromium',
  args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
})
try {
  for (const [index, file] of ['dist/Court.html', ...process.argv.slice(2)].entries()) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, offline: true })
    page.setDefaultTimeout(9000)
    const errors = []
    page.on('request', (r) => {
      if (r.url().startsWith('http')) errors.push(r.url())
    })
    page.on('pageerror', (e) => errors.push(e.message))
    page.on('dialog', async (d) => {
      errors.push(d.message())
      await d.dismiss()
    })
    const click = (selector) => page.locator(selector).click()
    const shot = async (tag) => {
      await page.waitForTimeout(150)
      await page.screenshot({ path: dir + '/continue-' + index + '-' + tag + '.jpg', quality: 94 })
    }
    await page.goto(pathToFileURL(resolve(file)).href)
    if (!index) {
      const sample = recordRoutines(16)
      // A private decision after the contact cannot be part of the new file.
      sample.turns.push({
        tick: sample.frames.at(-1).tick,
        seat: 1,
        thought: 'FUTURE_PRIVATE_TEST',
        result: { status: 'finished' },
      })
      await page.waitForSelector('#guide')
      await page.setInputFiles('#file', {
        name: 'day.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(sample)),
      })
    }
    await page.waitForSelector('#continue')
    await click('#log')
    const pickup = page.locator('#entries [data-kind=contact]').first()
    const tick = Number(await pickup.getAttribute('data-tick'))
    await pickup.click()
    await click('#closeLog')
    const selected = () => page.locator('#people button[aria-pressed=true]').textContent()
    const name = await selected()
    const jump = (t) =>
      page.locator('#seek').evaluate((el, n) => {
        el.value = String(n)
        el.dispatchEvent(new Event('input'))
      }, t)
    await jump(tick - 1)
    await shot('source')
    if (index === 0) await page.keyboard.press('g')
    else await click('#continue')
    await page.waitForSelector('#practice')
    assert.equal(await selected(), name)
    assert.equal(await page.isVisible('#seek'), false)
    assert.equal(await page.isVisible('#sight'), true)
    await page.waitForFunction(() =>
      document.querySelector('#guideState').textContent.includes('holding'),
    )
    await shot('hand')
    await page.keyboard.press('x')
    const download = page.waitForEvent('download')
    await click('#saveLocal')
    const saved = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    assert.equal(saved.usage.attempts, 0)
    assert.equal(saved.local, true)
    assert.ok(!JSON.stringify(saved).includes('FUTURE_PRIVATE_TEST'))
    assert.ok(!saved.turns.some((t) => t.image || t.thought || t.notes))
    const r = new Replay(saved)
    assert.equal(r.start, tick - 1)
    const pickups = entries(saved).filter((e) => e.kind === 'contact')
    assert.deepEqual(
      pickups.map((e) => e.tick),
      [tick],
    )
    const holder = saved.frames.at(-1).people[pickups[0].seat].id
    assert.ok(r.at(tick).items.some((i) => i.location.owner === holder))
    assert.equal(
      r.at(tick - 1).items.some((i) => i.location.owner === holder),
      false,
    )
    await click('#record')
    await page.waitForSelector('#continue')
    assert.equal(await selected(), name)
    await page.waitForFunction((t) => Number(document.querySelector('#seek').value) === t, tick - 1)
    await page.setViewportSize({ width: 390, height: 844 })
    await shot('phone')
    const inBounds = async (selector) => {
      const box = await page.locator(selector).boundingBox()
      assert.ok(
        box && box.x >= 0 && box.x + box.width <= 390 && box.y >= 0 && box.y + box.height <= 844,
        selector,
      )
    }
    await inBounds('#continue')
    await inBounds('#seek')
    const end = Number(await page.getAttribute('#seek', 'max'))
    await jump(end)
    await click('#continue')
    await page.waitForSelector('#practice')
    await shot('end')
    await inBounds('#record')
    await click('#record')
    await page.waitForFunction((t) => Number(document.querySelector('#seek').value) === t, end)
    assert.deepEqual(errors, [])
    console.log(file, name, 'continued from', r.start, 'contact', tick, 'returned at', end)
    await page.close()
  }
} finally {
  await browser.close()
}
