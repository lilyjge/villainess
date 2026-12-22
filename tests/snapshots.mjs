// Local visual regression captures. Usage: node tests/snapshots.mjs figure portrait gallery
import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'
const view = process.argv.slice(2)
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const width = Number(process.env.WIDTH) || 1360,
  height = Number(process.env.HEIGHT) || 824
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 1 })
page.on('pageerror', console.error)
page.on('console', (msg) => {
  if (msg.type() !== 'debug') console.log(msg.type(), msg.text().slice(0, 340))
})
await mkdir('test-results', { recursive: true })
try {
  await page.goto('http://127.0.0.1:5173/')
  await page.waitForSelector('body[data-ready=true]', { timeout: 18000, state: 'attached' })
  let i = 0
  for (const shot of view.length ? view : ['figure']) {
    if (['gallery', 'portrait', 'figure'].includes(shot)) {
      if (i || shot !== 'figure') await page.locator('[data-view="' + shot + '"]').click()
    } else if (shot === 'clean') await page.keyboard.press('h')
    else if (shot === 'start')
      await page.evaluate(() => {
        window.court.rehearse()
        window.court.pause()
      })
    else if (shot === 'scene') await page.locator('#scene').click()
    else if (['5', '10', '1'].includes(shot)) {
      await page.locator('#cast').click()
      await page.locator('[data-count="' + shot + '"]').click()
    } else if (shot.startsWith('yaw')) {
      await page.mouse.move(width * 0.74, height * 0.4)
      await page.mouse.down()
      await page.mouse.move(width * 0.74 - Number(shot.slice(3)) / 0.315, height * 0.4, {
        steps: 8,
      })
      await page.mouse.up()
    } else if (shot.startsWith('zoom')) {
      await page.mouse.move(width * 0.5, height * 0.5)
      await page.mouse.wheel(0, Number(shot.slice(4)))
    } else if (shot.startsWith('pan')) {
      await page.keyboard.down('Shift')
      await page.mouse.move(width * 0.5, height * 0.5)
      await page.mouse.down()
      await page.mouse.move(width * 0.5, height * (0.5 + Number(shot.slice(3)) / 100), { steps: 5 })
      await page.mouse.up()
      await page.keyboard.up('Shift')
    } else if (shot.startsWith('step')) {
      await page.evaluate(
        (t) => {
          window.court.pause()
          window.court.advance(t)
        },
        Number(shot.slice(4)),
      )
    } else if (shot.startsWith('do')) {
      await page.evaluate((action) => {
        window.court.pause()
        window.court.act({ action })
      }, shot.slice(2))
    } else if (['stroll', 'take', 'return', 'listen', 'bow', 'idle'].includes(shot)) {
      await page.locator('[data-action="' + shot + '"]').click()
    }
    await page.waitForTimeout(shot.startsWith('wait') ? parseInt(shot.slice(4)) : 930)
    await page.screenshot({
      path: 'test-results/' + String(i++).padStart(2, '0') + '-' + shot + '.png',
    })
  }
} finally {
  await browser.close()
}
