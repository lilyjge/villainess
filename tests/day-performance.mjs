// Same Mac/WebGL path as the gallery, with the new wardrobe and whole palace.
// The last rows add a 6 Hz private render for each resident, staggered by seat.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
const dir = 'test-results/day/performance'
await mkdir(dir, { recursive: true })
await visualWorker(async (page, { browser }) => {
  await page.setViewportSize({ width: 1920, height: 1080 })
  const gpu = await page.evaluate(async () => {
    const [{ loadModel }, { Viewer }, { Eyes }, { World }, { court }] = await Promise.all([
      import('/src/motion/rig.ts'),
      import('/src/viewer.ts'),
      import('/src/perception/eyes.ts'),
      import('/src/world/world.ts'),
      import('/src/day/room.ts'),
    ])
    const model = (await loadModel('/models/consort-day.glb')).scene
    const { PassingLook } = await import('/src/agent/passing-look.ts')
    const { BriefMotion } = await import('/src/perception/brief-motion.ts')
    const { JointLook } = await import('/src/agent/joint-look.ts')
    const canvas = document.createElement('canvas')
    canvas.style = 'display:block;position:fixed;inset:0;width:100vw;height:100vh;'
    document.body.append(canvas)
    const viewer = new Viewer(canvas, model)
    const sensors = new Eyes(model)
    sensors.encoding = 'rgb'
    const gl = canvas.getContext('webgl2')
    const ext = gl.getExtension('WEBGL_debug_renderer_info')
    const raf = () => new Promise((resolve) => requestAnimationFrame(resolve))
    window.testCourt = async ({ count, observe, view, ms }) => {
      const room = court(undefined, true, true, true, true, true).setup
      room.passing = 'yield'
      room.balanced = true
      room.planted = true
      room.interoception = true
      room.pacedSpeech = true
      room.socialGaze = 'motion'
      room.contactRoutes = true
      room.lowReach = true
      room.leanReach = true
      room.gatherSleeves = true
      room.eyeHead = true
      room.followHand = true
      room.carryLoads = true
      room.joinery = true
      const cast = room.people
      room.people = Array.from({ length: count }, (_, i) => ({
        ...cast[i % 5],
        id: 'bench-' + i,
        x: count === 1 ? 0 : -1.62 + (i % 5) * 0.86,
        z: i < 5 ? 2 : -3.7,
        yaw: Math.PI,
        gaze: { yaw: 0, pitch: 0.06 },
      }))
      const world = new World(room),
        s = world.state
      for (const [i, p] of s.people.entries()) {
        const walk = (z) => ({ action: 'walk', to: { x: p.x, z } })
        const a = i < 5 ? -3.4 : -8.38,
          b = i < 5 ? 2 : -3.7
        world.enqueue(p.id, walk(a), walk(b), walk(a))
      }
      const looking = s.people.map((_, i) => new PassingLook(109 + 113 * i))
      const movements = s.people.map(() => new BriefMotion())
      const cues = s.people.map((_, i) => new JointLook(109 + 113 * i))
      viewer.arrange(s)
      viewer.exterior(view === 'palace')
      viewer.frame('gallery', s, 0)
      if (view === 'palace') viewer.lens.direct(15.5, 0.93, 0.69, 1.1, 1.9, -2.1)
      else viewer.lens.direct(7, 0.19, 0.53, 1, 0.4, 0.2)
      viewer.lens.spin = true
      if (observe) {
        sensors.arrange(s)
        sensors.projections.enableAppearances(s.people.map((p) => p.id))
        sensors.projections.enableTracking(s.people.map((p) => p.id))
        sensors.projections.enableSpeechMotion(s.people.map((p) => p.id))
      }
      viewer.draw(s, 0, 0.01, true)
      if (observe) for (const p of s.people) sensors.read(s, p, 0)
      const draws = [],
        fences = []
      let prev = await raf(),
        start = prev,
        lag = 0,
        complete = 0,
        backlog = 0,
        captures = 0,
        eyeMs = 0
      for (let j = 0; j < 48 || prev - start < ms; j++) {
        const now = await raf()
        const delta = Math.min(0.1, (now - prev) / 1000)
        if (j >= 48) draws.push(now - prev)
        prev = now
        if (j === 47) start = prev
        lag += delta * 60
        while (lag >= 1) {
          world.step()
          lag--
          if (observe) {
            const t = performance.now()
            for (const [i, p] of s.people.entries())
              if (s.tick % 10 === Math.floor((i * 10) / count)) {
                const image = sensors.read(s, p, s.tick)
                // Include the optical comparison even as the eye moves.
                sensors.projections.briefMotion(
                  p.id,
                  s.tick,
                  s.tick,
                  p.yaw + p.gaze.yaw,
                  movements[i],
                )
                sensors.projections.facing(p.id, s.tick, s.tick, p.yaw + p.gaze.yaw)
                looking[i].observe(p, s.tick, (sector) =>
                  sensors.projections.orient(p.id, s.tick, s.tick, sector),
                )
                cues[i].observe(p, s.tick, () =>
                  sensors.projections.gestures(p.id, s.tick, s.tick, p.yaw + p.gaze.yaw),
                )
                if (image.width !== 448 || image.height !== 280) throw Error('Wrong exposure')
                if (j >= 48) captures++
              }
            if (j >= 48) eyeMs += performance.now() - t
          }
        }
        viewer.draw(s, 0, delta)
        if (j < 48) continue
        while (fences.length && gl.getSyncParameter(fences[0], gl.SYNC_STATUS) === gl.SIGNALED) {
          complete++
          gl.deleteSync(fences.shift())
        }
        backlog = Math.max(backlog, fences.length)
        fences.push(gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0))
      }
      for (const fence of fences) gl.deleteSync(fence)
      if (gl.getError() !== gl.NO_ERROR) throw Error('WebGL error')
      draws.sort((a, b) => a - b)
      const q = (v) => +draws[Math.floor((draws.length - 1) * v)].toFixed(1)
      return {
        count,
        view,
        observe,
        ...viewer.stats(),
        ms: Math.round(prev - start),
        samples: draws.length,
        fps: +((1000 * draws.length) / (prev - start)).toFixed(1),
        median: q(0.5),
        p95: q(0.95),
        worst: q(1),
        captures,
        eyeMs: Math.round(eyeMs),
        complete,
        backlog,
      }
    }
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  })
  const result = { gpu, chromium: browser.version(), runs: [] }
  console.log(result)
  for (const [count, observe, view = 'orbit'] of [
    [1, false],
    [5, false],
    [10, false],
    [5, false, 'palace'],
    [5, true],
    [10, true],
  ]) {
    const stats = await page.evaluate((args) => window.testCourt(args), {
      count,
      observe,
      view,
      ms: 4000,
    })
    console.log(JSON.stringify(stats))
    assert.equal(stats.height, 1080)
    assert.equal(stats.width, 1920)
    assert.ok(stats.complete > stats.samples * 0.85)
    if (observe) assert.ok(stats.captures >= count * 15)
    result.runs.push(stats)
    await page.screenshot({
      path: dir + '/' + view + '-' + count + '-' + Number(observe) + '.jpg',
      quality: 85,
    })
    await writeFile(dir + '/results.json', JSON.stringify(result, null, 2) + '\n')
  }
})
