import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
export const out = 'test-results/body/'
export async function offline(fn, width = 1440, height = 900, file = 'Body.html') {
  const browser = await chromium.launch({
    channel: 'chromium',
    args: ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist'],
  })
  try {
    const page = await browser.newPage({ viewport: { width, height } })
    const errors = []
    const record = (e) => {
      errors.push(String(e).slice(0, 350))
      console.error(errors.at(-1))
    }
    page.on('console', (m) => {
      if (m.type() === 'error') record(m.text())
    })
    page.on('pageerror', record)
    const url = pathToFileURL(out + file).href
    const allowed = [url, pathToFileURL(out + 'Body.html').href]
    page.on('request', (r) => {
      if (
        !allowed.includes(r.url().split('#')[0]) &&
        !r.url().startsWith('data:') &&
        !r.url().startsWith('blob:')
      )
        record(r.url())
    })
    await page.context().setOffline(true)
    await page.goto(url)
    await page.waitForSelector(file === 'Review.html' ? '#plot' : 'body[data-ready=true]', {
      timeout: 30000,
    })
    await fn(page)
    assert.deepEqual(errors, [])
  } finally {
    await browser.close()
  }
}
