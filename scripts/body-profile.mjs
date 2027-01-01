// Helpers for tests/body-performance.mjs. The detailed timing probes run
// on a separate replay so they cannot inflate the ordinary frame costs.
import assert from 'node:assert/strict'

export async function idle(page) {
  const session = await page.context().newCDPSession(page)
  try {
    await session.send('Performance.enable')
    const metrics = async () => {
      const { metrics } = await session.send('Performance.getMetrics')
      return Object.fromEntries(metrics.map(({ name, value }) => [name, value]))
    }
    const counters = () =>
      page.evaluate(() => ({
        tick: palace.run.w.tick,
        exposures: palace.eyes.exposures,
        renders: palace.lens.renderer.info.render.frame,
      }))
    // Settle the last invalidation, then allow no polling or animation in the page.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    )
    const start = await counters(),
      a = await metrics()
    await page.waitForTimeout(750)
    const b = await metrics(),
      end = await counters()
    assert.deepEqual(end, start)
    return {
      wallMs: (b.Timestamp - a.Timestamp) * 1000,
      taskMs: (b.TaskDuration - a.TaskDuration) * 1000,
      scriptMs: (b.ScriptDuration - a.ScriptDuration) * 1000,
      layouts: b.LayoutCount - a.LayoutCount,
      ticks: end.tick - start.tick,
      images: end.exposures - start.exposures,
      draws: end.renders - start.renders,
    }
  } finally {
    await session.detach()
  }
}

export async function profileFollow(page) {
  const expected = await page.evaluateHandle(() => ({
    world: JSON.stringify(palace.run.w.save()),
    senses: JSON.stringify(palace.run.senses.save()),
    tick: palace.run.w.tick,
  }))
  const session = await page.context().newCDPSession(page)
  try {
    const physicsOnly = await page.evaluate((end) => {
      palace.seek(148)
      const { w } = palace.run
      // Run the same state in a second world. No cameras, public draws,
      // checkpoints or observation packets. Body feedback remains active.
      const copy = new w.constructor(w.fixture, w.save())
      try {
        const ticks = end.tick - copy.tick
        const start = performance.now()
        copy.advance(ticks)
        const ms = performance.now() - start
        return {
          ticks,
          ms,
          msPerTick: ms / ticks,
          exact: JSON.stringify(copy.save()) === end.world,
        }
      } finally {
        copy.free()
      }
    }, expected)
    assert(physicsOnly.exact)
    await session.send('Profiler.enable')
    await session.send('Profiler.start')
    const measured = await page.evaluate(async () => {
      const { run, lens, eyes } = palace
      const camera = eyes.eyes.renderer,
        world = run.w
      const rows = {},
        restore = []
      let parent
      function time(object, method, label) {
        const original = object[method]
        if (typeof original !== 'function') throw Error('Missing timer target ' + label)
        const row = (rows[label] = { calls: 0, selfMs: 0, totalMs: 0 })
        restore.push(() => {
          object[method] = original
        })
        object[method] = function (...args) {
          const outer = parent,
            start = performance.now()
          parent = row
          try {
            return original.apply(this, args)
          } finally {
            const dt = performance.now() - start
            row.calls++
            row.totalMs += dt
            row.selfMs += dt
            if (outer) outer.selfMs -= dt
            parent = outer
          }
        }
      }
      const frames = 150,
        start = world.tick,
        exposures = eyes.exposures
      try {
        time(world, 'step', 'physics')
        time(world, 'drive', 'commands')
        time(world, 'ground', 'support')
        time(world, 'sync', 'kinematics')
        time(world.meter, 'sample', 'forces')
        time(world.meter, 'release', 'releaseContacts')
        time(run.senses, 'sample', 'sensing')
        time(run, 'snapshot', 'checkpoint')
        time(eyes.set, 'pose', 'eyePose')
        time(eyes.eyes, 'capture', 'camera')
        time(camera, 'render', 'eyeSubmit')
        time(camera.getContext(), 'readPixels', 'readback')
        time(camera.domElement, 'toDataURL', 'png')
        time(lens, 'draw', 'spectator')
        time(lens.set, 'pose', 'spectatorPose')
        time(lens.renderer, 'render', 'spectatorSubmit')
        for (let i = 0; i < frames; i++) {
          await new Promise((resolve) => requestAnimationFrame(resolve))
          run.advance(2)
          palace.render()
        }
      } finally {
        for (const undo of restore.reverse()) undo()
      }
      return { frames, ticks: world.tick - start, images: eyes.exposures - exposures, rows }
    })
    const { profile } = await session.send('Profiler.stop')
    const exact = await page.evaluate(
      (end) =>
        JSON.stringify(palace.run.w.save()) === end.world &&
        JSON.stringify(palace.run.senses.save()) === end.senses,
      expected,
    )
    assert(exact, 'Profiling changed the replay or personal history')
    const wasm = new Set(
      profile.nodes
        .filter(
          ({ callFrame }) =>
            callFrame.url.startsWith('wasm:') || callFrame.functionName.startsWith('wasm-function'),
        )
        .map((n) => n.id),
    )
    const wasmSamples = profile.samples.filter((id) => wasm.has(id)).length
    assert.equal(measured.images, measured.frames)
    assert.equal(measured.rows.spectator.calls, measured.frames)
    return { ...measured, exact, physicsOnly, wasmSamples, samples: profile.samples.length }
  } finally {
    await expected.dispose()
    await session.detach()
  }
}
