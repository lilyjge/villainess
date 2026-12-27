// Playwright on a local Vite preview or development server. No remote services.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { createServer, preview } from 'vite'
import { chromium } from 'playwright'
const production = process.argv.includes('--production')
const offline = process.argv.includes('--offline')
const simulation = process.argv.includes('--simulation')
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
  ? pathToFileURL(simulation ? 'dist/Simulation.html' : 'dist/Palace.html').href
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
  await page.goto(url + (simulation && !offline ? '?simulation' : ''))
  await page.waitForFunction(() => document.body.dataset.ready === 'true', null, { timeout: 30000 })
  const click = (s) => page.locator(s).click()
  const snap = (name) => page.screenshot({ path: 'test-results/' + name + '.png' })
  const observe = () => page.evaluate(() => window.court.observe())
  const advance = (s) =>
    page.evaluate((sec) => {
      window.court.pause()
      return window.court.advance(sec)
    }, s)
  // Reuse the initial physical room for every size. Leave the gallery
  // benchmark unchanged so earlier measurements remain comparable.
  const room = simulation && benchmark ? await observe() : null
  const populate = async (n, view) => {
    await page.evaluate(
      ({ count, view, room }) => {
        const people = Array.from({ length: count }, (_, i) => ({
          id: 'person-' + i,
          x: count === 1 ? 0 : i % 2 === 0 ? -0.97 : 0.97,
          yaw: i % 2 === 0 ? 0.27 : -0.27,
          z: count === 1 ? 1.2 : (room ? 1.95 : 3.08) - Math.floor(i / 2) * 2.09,
          fabric: i % 2 === 0 ? 0xffffff : 0xffa89d,
        }))
        const inputs = people.map((p, seat) => ({
          seat,
          steps: [
            { action: 'wait', ticks: 5 + seat * 6 },
            { action: 'bow', lowerEyes: seat % 2 === 0 },
            { action: 'point', hand: 'left', ticks: 85 },
            { action: 'walk', to: { x: p.x, z: p.z + 0.85 } },
            { action: 'bow', lowerEyes: seat % 2 !== 0 },
          ],
        }))
        const phases = [0, 2, 4, 6, 8, 1, 3, 5, 7, 9]
        const profiles = new Map(
          people.map((p, i) => [
            p.id,
            {
              context: { goal: '', memories: [], places: [] },
              visualPhase: phases[i],
            },
          ]),
        )
        window.court.load({
          title: 'Frame timing',
          setup: room ? { ...room, people } : { people, items: [], panels: [], tables: [], cases: [] },
          inputs,
          profiles,
          view: { height: 7.46, yaw: 0, tilt: 0.55 },
        })
        if (view !== 'gallery') window.court.frame('figure')
        window.court.play()
      },
      { count: n, view, room },
    )
  }
  if (benchmark) {
    await click('#hide')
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
      await populate(n, view)
      await page.waitForTimeout(1500)
      await snap((simulation ? 'physical-bench-' : 'bench-') + n + '-' + view)
      const stats = await page.evaluate(async (sample) => {
        const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
        const gl = document.querySelector('canvas').getContext('webgl2')
        const intervals = [],
          pending = [],
          latency = []
        const { tick: startTick, draws: startDraws } = window.court.stats()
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
          simulatedSeconds: +((budget.tick - startTick) / 60).toFixed(2),
          meanFps: +(((budget.draws - startDraws) * 1000) / (prev - start)).toFixed(1),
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
      assert.equal(stats.width, 1920)
      assert.equal(stats.height, 1080)
      assert(stats.counts.draws > n && stats.counts.images >= n)
      assert.equal(stats.counts.calls + stats.counts.retries, 0)
      if (view !== 'follow') assert(stats.triangles >= stats.trianglesPerModel * n)
      assert(stats.gpuFencesCompleted > stats.frames * 0.9)
    }
    const report = simulation ? 'physical-performance' : 'performance'
    await writeFile('test-results/' + report + '.json', JSON.stringify(results, null, 2) + '\n')
  } else if (simulation) {
    const start = await observe()
    assert(start.dynamics && start.westRooms && start.canopies.length)
    assert.equal(start.people.length, 1)
    await snap('palace-physical')
    const first = await page.evaluate(() => window.court.actor(0).input())
    assert(first.images[0].png.startsWith('data:image/png;base64,'))
    await click('[data-view="portrait"]')
    await page.waitForTimeout(850)
    await snap('palace-portrait')
    assert.deepEqual(await observe(), start)
    assert(await advance(1.5))
    const end = await observe()
    const load = end.items.find((item) => item.id === 'sample')
    assert.equal(load.location.at.y, end.tables[0].height)
    assert.equal((await page.evaluate(() => window.court.stats())).counts.calls, 0)
    await page.evaluate(() => window.court.restart())
    assert(await advance(1.5))
    assert.deepEqual(await observe(), end)
    await page.selectOption('#action', 'hand')
    const aim = await page.locator('#aim').boundingBox()
    await page.mouse.click(aim.x + aim.width * 0.63, aim.y + aim.height * 0.74)
    assert(await advance(1.5))
    const struck = (await observe()).items.find((item) => item.id === 'bamboo')
    assert.notDeepEqual(struck.location, start.items.find((item) => item.id === 'bamboo').location)
    console.log('Physical room, private image, independent camera and repeatable landing passed.')
  } else {
    await checkGallery({ page, click, snap, observe, advance })
  }
  assert.deepEqual(outside, [], 'No requests outside the local app')
  assert.deepEqual(errors, [], 'No browser errors')
} finally {
  if (browser) await browser.close()
  if (server) await server.close()
}

async function checkGallery({ page, click, snap, observe, advance }) {
  const select = async (keyword) => {
    const index = await page.evaluate(
      (k) => window.court.rooms.findIndex((s) => s.includes(k)),
      keyword,
    )
    assert(index >= 0, keyword)
    await page.selectOption('#trial', String(index))
  }
  const packet = async (seat = 0) => page.evaluate((i) => window.court.actor(i).input(), seat)
  const stats = () => page.evaluate(() => window.court.stats())
  const first = await observe()
  assert.equal(first.people.length, 2)
  assert(first.people.every((p) => !p.active && !p.queue.length))
  assert((await stats()).paused)
  const seen = await packet()
  assert(seen.images[0].png.startsWith('data:image/png;base64,'))
  assert.notEqual((await packet(1)).images[0].png, seen.images[0].png)
  await snap('gallery')
  await click('[data-view="portrait"]')
  await page.waitForTimeout(850)
  await snap('portrait')
  const from = await page.evaluate(() => window.court.camera())
  await page.mouse.move(400, 360)
  await page.mouse.down()
  await page.mouse.move(260, 530, { steps: 6 })
  await page.mouse.up()
  await page.mouse.wheel(0, 300)
  await page.waitForTimeout(420)
  assert.notDeepEqual(await page.evaluate(() => window.court.camera()), from)
  assert.deepEqual(await observe(), first)
  assert((await packet()).images[0].png === seen.images[0].png)
  await click('#hide')
  await click('#restore')
  await click('#step')
  assert.equal((await observe()).tick, 60)
  await click('#inspect')
  assert.equal((await packet()).tick, 70)
  await click('#restart')
  assert.deepEqual(await observe(), first)
  await click('#packet')
  const text = await page.textContent('#json')
  assert(text.includes('uv from top left') && !/bamboo|cases|command|location/.test(text))
  await page.keyboard.press('Escape')

  // A real click, cancellation before contact and a second attempt.
  await select('reach for paper')
  const image = page.locator('#picture')
  const hit = async () => {
    const box = await image.boundingBox()
    await page.mouse.click(box.x + box.width * 0.51, box.y + box.height * 0.515)
    await page.evaluate(() => window.court.pause())
  }
  await hit()
  assert((await observe()).tick < 73)
  await click('#cancel')
  await advance(2)
  assert('at' in (await observe()).items[0].location)
  await click('#inspect')
  await hit()
  await advance(2.5)
  assert.deepEqual((await observe()).items[0].location, { owner: 'reader', hand: 'right' })
  await click('#inspect')
  assert.equal((await packet()).self.hands.right, 'light load')
  await snap('grip')
  await select('simultaneous')
  await advance(2.5)
  assert.equal(
    await page.evaluate(
      () => window.court.archive().effects.filter((e) => e.kind === 'transfer').length,
    ),
    1,
  )

  await select('left in view')
  await click('#play')
  await page.waitForFunction(() => window.court.stats().paused && window.court.stats().tick === 70)
  const signal = await packet()
  assert.deepEqual(
    signal.images.map((im) => im.tick),
    [20, 50],
  )
  assert.equal(signal.sensations[0].words, 'This way.')
  const saved = await observe()
  await click('#images button:first-child')
  assert.equal((await observe()).tick, 20)
  assert.equal((await observe()).people[1].active.command.action, 'point')
  assert((await page.getAttribute('#picture', 'src')) === signal.images[0].png)
  await snap('pointing')
  await click('#previous')
  assert.equal((await observe()).tick, 0)
  await click('#next')
  assert.equal((await observe()).tick, 50)
  await click('#live')
  assert.deepEqual(await observe(), saved)
  await page.selectOption('#person', '1')
  assert((await page.getAttribute('#picture', 'src')) === (await packet(1)).images.at(-1).png)
  await page.selectOption('#person', '0')
  const [download] = await Promise.all([page.waitForEvent('download'), click('#save')])
  const path = await download.path()
  await select('right behind silk')
  await advance(70 / 60)
  const hidden = await packet()
  assert.deepEqual(
    hidden.images.map((im) => im.tick),
    [50],
  )
  assert.equal(hidden.sensations[0].words, 'This way.')
  await snap('behind-silk')
  await page.setInputFiles('#file', path)
  await page.waitForFunction(() => window.court.stats().reviewing)
  await click('#next')
  await click('#images button:first-child')
  assert.equal((await observe()).tick, 20)
  assert((await page.getAttribute('#picture', 'src')) === signal.images[0].png)
  assert.equal((await stats()).counts, null)
  assert(await page.locator('#play').isDisabled())
  assert(await page.locator('#aim').isDisabled())

  await select('three listeners')
  await advance(1)
  assert.equal((await packet()).sensations[0].sound, 'voice')
  assert.equal((await packet()).sensations[0].words, undefined)
  assert.equal((await packet(1)).sensations[0].speaker, 'my neighbour')
  assert.equal((await packet(2)).sensations.length, 0)
  await advance(4)
  assert.equal((await observe()).panels[0].open, true)
  assert((await packet()).sensations.some((e) => e.words === 'The bell has rung.'))
  await snap('listeners')
  await select('folded fan')
  await advance(21.5)
  let state = await observe()
  assert.equal(state.cases[0].angle, 0)
  assert('at' in state.items[0].location)
  assert(state.items[0].location.at.y > state.cases[0].y)
  await page.selectOption('#person', '1')
  await advance(13.5)
  state = await observe()
  assert.equal(state.cases[0].angle, Math.PI / 2)
  await snap('reopened')
  await select('jade seal')
  await advance(35)
  assert.equal((await observe()).cases[0].angle, Math.PI / 2)
  await page.selectOption('#person', '1')
  await snap('courtyard')
  const { counts } = await stats()
  assert.equal(counts.calls + counts.retries, 0)
  console.log('Courtyard', counts)

  await select('free play')
  for (const [width, height] of [
    [320, 680],
    [375, 667],
    [390, 844],
    [510, 705],
    [662, 725],
    [812, 730],
    [844, 390],
    [1024, 768],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(100)
    const overflow = await page.evaluate(() => {
      const elements = [
        ...document.querySelectorAll('header,footer,nav,#inspector,button,select,.timeline'),
      ]
      return elements
        .filter((el) => {
          const b = el.getBoundingClientRect()
          return (
            b.width &&
            (b.left < -1 ||
              b.right > innerWidth + 1 ||
              (el.tagName === 'BUTTON' && el.scrollWidth > el.clientWidth + 1))
          )
        })
        .map((el) => el.id || el.className || el.textContent)
    })
    assert.deepEqual(overflow, [], 'overflow at ' + width + ': ' + overflow)
    if (width === 390 || height === 390) await snap(height === 390 ? 'landscape' : 'phone')
  }
  console.log(
    'Camera, live actions, contested reach, private view, JSON replay, rooms and small screens passed.',
  )
}
