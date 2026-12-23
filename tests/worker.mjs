import { chromium } from 'playwright'
import { createServer } from 'vite'
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'

export async function visualWorker(check) {
  const host = '127.0.0.1'
  const server = await createServer({ server: { host, port: 0, hmr: false } })
  await server.listen()
  const origin = 'http://' + host + ':' + server.httpServer.address().port
  let browser
  try {
    browser = await chromium.launch({
      headless: true,
      channel: 'chromium',
      args:
        process.platform === 'darwin'
          ? ['--enable-gpu', '--use-angle=metal', '--ignore-gpu-blocklist']
          : [],
    })
    const context = await browser.newContext()
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e.message.slice(0, 500))
    })
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text().slice(0, 500))
      if (m.type() !== 'debug') console.log(m.text().slice(0, 1500))
    })
    context.on('request', (r) => {
      if (![origin + '/', 'data:', 'blob:'].some((prefix) => r.url().startsWith(prefix)))
        errors.push(r.url())
    })
    await page.goto(origin + '/tests/perception.html')
    await page.evaluate(async () => {
      const [{ loadModel }, { artworkReady }, { Eyes }, { World }, { Run }, { Stage }] =
        await Promise.all([
          import('/src/motion/rig.ts'),
          import('/src/art/paint.ts'),
          import('/src/perception/eyes.ts'),
          import('/src/world/world.ts'),
          import('/src/perception/run.ts'),
          import('/src/art/stage.ts'),
        ])
      const [{ scene }] = await Promise.all([loadModel('/models/consort.glb'), artworkReady])
      const eyes = new Eyes(scene)
      const start = (setup, options = {}) => {
        const w = new World(setup)
        eyes.arrange(w.state)
        return new Run(w, eyes.read, { recordRaw: true, ...options })
      }
      Object.assign(window, { start, eyes, scene, Stage })
    })
    await mkdir('test-results/senses', { recursive: true })
    await check(page, { browser, origin })
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    await server.close()
  }
}
export function saveView(name, png) {
  return writeFile('test-results/senses/' + name + '.png', Buffer.from(png.split(',')[1], 'base64'))
}
