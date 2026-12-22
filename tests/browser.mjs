// Playwright on a local Vite preview or development server. No remote services.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createServer, preview } from 'vite'
import { chromium } from 'playwright'
const production = process.argv.includes('--production')
const offline = process.argv.includes('--offline')
const benchmark = process.argv.includes('--benchmark')
const duration = Number(process.env.SAMPLE_MS) || 5000
const port = 0,
  host = '127.0.0.1'
const server = offline
  ? null
  : production
    ? await preview({ preview: { port, host } })
    : await createServer({ server: { port, host } })
if (!production && server) await server.listen()
const url = offline
  ? pathToFileURL('output/protagonist/The-Crimson-Sachet.html').href
  : 'http://' + host + ':' + server.httpServer.address().port + '/'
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
  const page = await browser.newPage({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  })
  const errors = [],
    outside = []
  page.on('pageerror', (e) => {
    console.error(e.message.slice(0, 250))
    errors.push(e.message.slice(0, 250))
  })
  page.on('console', (m) => {
    if (m.type() === 'error') {
      console.error(m.text().slice(0, 250))
      errors.push(m.text().slice(0, 250))
    }
  })
  page.on('request', (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith('data:') && !r.url().startsWith('blob:'))
      outside.push(r.url())
  })
  await mkdir('test-results', { recursive: true })
  if (offline) await page.context().setOffline(true)
  await page.goto(url)
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 30000 })
  const click = (s) => page.locator(s).click()
  const snap = (name) => page.screenshot({ path: 'test-results/' + name + '.png' })
  const observe = () => page.evaluate(() => window.court.observe())
  const advance = (s) =>
    page.evaluate((sec) => {
      window.court.pause()
      return window.court.advance(sec)
    }, s)
  const perform = (cmd) => page.evaluate((c) => window.court.act(c), cmd)
  const count = async (n) => {
    await click('#cast')
    await click('[data-count="' + n + '"]')
    assert.equal(await page.locator('#number').textContent(), String(n))
    assert.equal(await page.evaluate(() => window.court.stats().casts), n)
  }
  if (benchmark) {
    const info = await page.evaluate(() => {
      const gl = document.querySelector('canvas').getContext('webgl2')
      const ext = gl.getExtension('WEBGL_debug_renderer_info')
      return {
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
        browser: navigator.userAgent,
        dpr: window.devicePixelRatio,
      }
    })
    console.log(info)
    const results = {
      ...info,
      production,
      version: browser.version(),
      sampleMs: duration,
      cases: [],
    }
    for (const [n, view] of [
      [1, 'single'],
      [5, 'gallery'],
      [10, 'gallery'],
      [5, 'follow'],
    ]) {
      if (n > 1) await count(n)
      if (view === 'follow') await click('[data-view="figure"]')
      await page.waitForTimeout(1500)
      await snap('bench-' + n + '-' + view)
      if (view === 'follow') assert(await perform({ action: 'walk', x: 0.04, z: -4.97 }))
      const stats = await page.evaluate(async (sample) => {
        const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const gl = document.querySelector('canvas').getContext('webgl2')
        const intervals = [],
          pending = [],
          latency = []
        let maxBacklog = 0
        let prev = await raf(),
          start = prev
        while (prev - start < sample) {
          const at = await raf()
          intervals.push(at - prev)
          prev = at
          // Nonblocking GPU fences measure how many prior renders remain
          // outstanding without forcing a framebuffer readback every frame.
          while (
            pending.length &&
            gl.getSyncParameter(pending[0].sync, gl.SYNC_STATUS) === gl.SIGNALED
          ) {
            const f = pending.shift()
            latency.push(intervals.length - f.frame)
            gl.deleteSync(f.sync)
          }
          maxBacklog = Math.max(maxBacklog, pending.length)
          pending.push({
            sync: gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0),
            frame: intervals.length,
          })
        }
        for (const f of pending) gl.deleteSync(f.sync)
        if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL reported a rendering error')
        intervals.sort((a, b) => a - b)
        latency.sort((a, b) => a - b)
        const q = (p) => +intervals[Math.floor((intervals.length - 1) * p)].toFixed(2)
        const { fps, ...budget } = window.court.stats()
        return {
          ...budget,
          frames: intervals.length,
          elapsedMs: Math.round(prev - start),
          meanFps: +((intervals.length * 1000) / (prev - start)).toFixed(1),
          medianFrameMs: q(0.5),
          p95FrameMs: q(0.95),
          worstFrameMs: q(1),
          gpuFencesCompleted: latency.length,
          medianGpuCompletionFrames: latency[Math.floor(latency.length / 2)],
          maxBacklog,
        }
      }, duration)
      stats.view = view
      results.cases.push(stats)
      console.log(stats)
      assert.equal(stats.casts, n)
      if (view !== 'follow') assert(stats.triangles >= stats.trianglesPerModel * n)
      assert(stats.gpuFencesCompleted > stats.frames * 0.9)
    }
    await writeFile('test-results/performance.json', JSON.stringify(results, null, 2) + '\n')
  } else {
    assert.equal((await observe()).action, 'idle')
    await click('#pause')
    const paused = await observe()
    assert(paused.paused)
    const firstSight = await page.evaluate(() => window.court.perceive())
    await page.waitForTimeout(160)
    assert.deepEqual(await observe(), paused)
    await click('[data-view="portrait"]')
    await page.waitForTimeout(640)
    assert.deepEqual(
      await page.evaluate(() => window.court.perceive()),
      firstSight,
      'Camera changes never reveal character information',
    )
    await advance(1)
    await snap('portrait')
    await click('[data-action="listen"]')
    await advance(0.94)
    assert.equal((await observe()).phase, 'listen')
    await snap('listen')
    await click('[data-view="figure"]')
    await click('[data-action="bow"]')
    await advance(1.46)
    assert.equal((await observe()).phase, 'bow')
    await snap('bow')
    await advance(1.8)
    assert.equal((await observe()).phase, 'idle')
    await click('#sachet')
    await advance(5.7)
    const held = await observe()
    assert(held.carrying)
    assert.equal(held.hook, null)
    await snap('carrying')
    await click('#sachet')
    await advance(5)
    const returned = await observe()
    assert(!returned.carrying)
    assert(returned.hook.y > 1)
    assert.equal(await perform({ action: 'walk', x: -1.38, z: 0.45 }), false)
    assert(await perform({ action: 'walk', x: 1.68, z: -12.35 }))
    await advance(18)
    assert(Math.abs((await observe()).z + 12.35) < 0.001)
    await snap('through-the-gate')
    assert(await perform({ action: 'take' }))
    await advance(21)
    assert((await observe()).carrying)
    await click('[data-view="gallery"]')
    await advance(1.3)
    const start = await observe()
    await page.mouse.click(960, 730)
    await advance(3)
    const end = await observe()
    assert(Math.hypot(end.x - start.x, end.z - start.z) > 0.2, 'Floor picking')
    await page.keyboard.down('a')
    await page.waitForTimeout(920)
    await page.keyboard.up('a')
    assert((await observe()).x < end.x - 0.04, 'Camera-relative keyboard input')
    await page.keyboard.press('h')
    assert(await page.locator('header').isHidden())
    await page.keyboard.press('Escape')
    assert(await page.locator('header').isVisible())
    await click('#spin')
    assert.equal(await page.locator('#spin').getAttribute('aria-pressed'), 'true')
    await page.mouse.move(555, 500)
    await page.mouse.down()
    await page.mouse.move(477, 460, { steps: 4 })
    await page.mouse.up()
    assert.equal(await page.locator('#spin').getAttribute('aria-pressed'), 'false')
    await click('#cast')
    await click('#show-stats')
    await page.waitForFunction(() =>
      document.querySelector('#performance').textContent.includes('fps'),
    )
    await page.keyboard.press('Escape')
    for (const n of [5, 10, 1]) await count(n)
    await click('#scene')
    await advance(1.5)
    assert((await observe()).rehearsing)
    await click('[data-view="portrait"]')
    await advance(1)
    assert((await observe()).rehearsing, 'Changing the camera left the rehearsal alone')
    await click('[data-action="bow"]')
    await advance(1)
    assert(!(await observe()).rehearsing, 'Input interrupts the rehearsal')
    await click('#scene')
    await advance(27.5)
    const done = await observe()
    assert(!done.rehearsing && done.carrying && done.phase === 'idle')
    await click('[data-view="gallery"]')
    await advance(1.22)
    await page.keyboard.down('Shift')
    await page.mouse.move(900, 397)
    await page.mouse.down()
    await page.mouse.move(958, 735, { steps: 5 })
    await page.mouse.up()
    await page.keyboard.up('Shift')
    await advance(1.4)
    const detached = await page.evaluate(() => window.court.camera())
    assert(detached.detached)
    assert(await perform({ action: 'walk', x: 0.2, z: -3.5 }))
    await advance(3.7)
    const after = await page.evaluate(() => window.court.camera())
    assert(Math.abs(detached.focus[2] - after.focus[2]) < 0.004)
    assert(Math.abs(done.z - (await observe()).z) > 1)
    await click('[data-view="figure"]')
    assert(!(await page.evaluate(() => window.court.camera())).detached)
    await page.setViewportSize({ width: 393, height: 852 })
    await page.reload()
    await page.waitForFunction(() => document.body.dataset.ready === 'true')
    await advance(0.44)
    await snap('mobile')
    const check = () =>
      page.evaluate(() =>
        Array.from(document.querySelectorAll('header button,footer button')).every((b) => {
          const r = b.getBoundingClientRect()
          return r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight
        }),
      )
    assert(await check(), 'Phone controls fit')
    for (const [width, height] of [
      [375, 667],
      [510, 705],
      [565, 721],
      [662, 725],
      [812, 730],
    ]) {
      await page.setViewportSize({ width, height })
      await advance(0.09)
      await snap('panel-' + width)
      assert(await check(), 'Controls fit panel width ' + width)
    }
    await page.setViewportSize({ width: 393, height: 852 })
    await click('#sachet')
    await advance(6)
    assert(await check(), 'Return label fits')
    await page.setViewportSize({ width: 844, height: 390 })
    await advance(0.1)
    await snap('landscape')
    assert(await check(), 'Landscape controls fit')
    console.log('Browser controls, locomotion, handoff, gate, crowd, phone and landscape passed.')
  }
  assert.deepEqual(outside, [], 'No requests outside the local app')
  assert.deepEqual(errors, [], 'No browser errors')
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
}
