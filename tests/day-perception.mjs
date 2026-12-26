import { visualWorker } from '../scripts/visual-worker.mjs'
import { writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

await visualWorker(async (page) => {
  const results = await page.evaluate(async () => {
    const { court, cast } = await import('/src/day/room.ts')
    const { openShared } = await import('/src/agent/shared.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { Viewer } = await import('/src/viewer.ts')
    const scene = (await loadModel('/models/consort-day.glb')).scene
    const eyes = new Eyes(scene)
    const trial = court(cast.slice(0, 2))
    const viewer = new Viewer(document.createElement('canvas'), scene)
    const run = (hidden, side, orbit) => {
      const w = trial.setup
      Object.assign(
        w.people[1],
        hidden
          ? { x: -4.5, z: 4.93, yaw: Math.PI / 2, gaze: { pitch: 0.18, yaw: 0 } }
          : { x: 1.28, z: 4.06, yaw: Math.PI, gaze: { pitch: 0.8, yaw: 0 } },
      )
      w.items[0].location.at.x = 1.28 + side * 0.23
      const session = openShared(eyes, trial, {
        turns: [1, 2],
        openingOnly: true,
        approach: true,
        decisionTicks: 150,
        intervalTicks: 60,
      })
      const open = session.advance(0)
      const requests = [open.arrivals[1]]
      if (orbit) {
        const s = session.snapshot()
        viewer.arrange(s)
        viewer.exterior(true)
        viewer.frame('gallery', s, 0)
        viewer.draw(s, 0, 0.1, true)
      }
      const answer = (speech) => ({
        action: null,
        speech: speech ? { text: 'Good morning.', volume: 'normal' } : null,
        reconsiderAfterSeconds: 1,
      })
      for (const a of open.arrivals) session.finishTurn(a, answer(!a.seat))
      let state
      do {
        state = session.advance(240)
        for (const a of state.arrivals) {
          if (a.seat === 1) requests.push(a)
          session.finishTurn(a, answer(false))
        }
      } while (!state.done)
      session.finish()
      return requests
    }
    const pairs = []
    for (const hidden of [false, true]) {
      const a = run(hidden, -1, false),
        b = run(hidden, 1, true),
        c = run(hidden, -1, true)
      const clean = (x) => JSON.stringify(x, (k, v) => (k === 'png' ? '' : v))
      pairs.push({
        hidden,
        equal: JSON.stringify(a) === JSON.stringify(b),
        metadata: clean(a) === clean(b),
        camera: JSON.stringify(a) === JSON.stringify(c),
        ticks: a.map((x) => x.packet.tick),
        image: a[0].packet.images[0].png,
      })
    }
    return pairs
  })
  await mkdir('test-results/day/views', { recursive: true })
  for (const { image, ...check } of results) {
    console.log(check)
    assert.equal(check.equal, check.hidden)
    assert.ok(check.camera && check.metadata)
    assert.equal(check.ticks.length, 2)
    await writeFile(
      'test-results/day/views/' + (check.hidden ? 'hidden' : 'visible') + '.png',
      Buffer.from(image.split(',')[1], 'base64'),
    )
  }
})
