import { visualWorker } from '../scripts/visual-worker.mjs'
import { writeFile, mkdir } from 'node:fs/promises'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
import assert from 'node:assert/strict'

await visualWorker(async (page) => {
  const results = await page.evaluate(
    async (fixture) => {
      const { court, cast, dayScene } = await import('/src/day/room.ts')
      const { openShared } = await import('/src/agent/shared.ts')
      const { loadModel } = await import('/src/motion/rig.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { Viewer } = await import('/src/viewer.ts')
      const scene = (await loadModel('/models/consort-day.glb')).scene
      const eyes = new Eyes(scene)
      const viewer = new Viewer(document.createElement('canvas'), scene)
      const run = (custom, hidden, side, orbit) => {
        const trial = custom ? dayScene(fixture) : court(cast.slice(0, 2))
        const listener = custom ? 0 : 1
        const w = trial.setup
        if (custom) {
          w.pacedSpeech = true
          // Same room, same observer and same words. The only intervention
          // within each pair is a small move of the sample block.
          if (hidden)
            w.panels.push({ x: 13, y: 0, z: -9.75, width: 2.5, depth: 0.08, height: 2, loss: 4 })
        } else {
          Object.assign(
            w.people[listener],
            hidden
              ? { x: -4.5, z: 4.93, yaw: Math.PI / 2, gaze: { pitch: 0.18, yaw: 0 } }
              : { x: 1.28, z: 4.06, yaw: Math.PI, gaze: { pitch: 0.8, yaw: 0 } },
          )
        }
        w.items[0].location.at.x += side * 0.23
        const session = openShared(eyes, trial, {
          turns: custom ? [2, 1] : [1, 2],
          openingOnly: true,
          approach: true,
          decisionTicks: 150,
          intervalTicks: 60,
        })
        const open = session.advance(0)
        const requests = [open.arrivals[listener]]
        if (orbit) {
          const s = session.snapshot()
          viewer.arrange(s)
          viewer.exterior(!custom)
          viewer.frame('gallery', s, 0)
          viewer.draw(s, 0, 0.1, true)
        }
        const answer = (speech) => ({
          action: null,
          speech: speech ? { text: 'Good morning.', volume: 'normal' } : null,
          reconsiderAfterSeconds: 1,
        })
        for (const a of open.arrivals) session.finishTurn(a, answer(a.seat !== listener))
        let state
        do {
          state = session.advance(240)
          for (const a of state.arrivals) {
            if (a.seat === listener) requests.push(a)
            session.finishTurn(a, answer(false))
          }
        } while (!state.done)
        session.finish()
        return requests
      }
      const pairs = []
      for (const custom of [false, true, false])
        for (const hidden of [false, true]) {
          const a = run(custom, hidden, -1, false),
            b = run(custom, hidden, 1, true),
            c = run(custom, hidden, -1, true)
          const clean = (x) => JSON.stringify(x, (k, v) => (k === 'png' ? '' : v))
          pairs.push({
            hidden,
            custom,
            words: a.flatMap((t) => t.packet.sensations.filter((e) => e.words).map((e) => e.words)),
            private:
              !custom ||
              (!JSON.stringify(a).includes('Storage') &&
                !JSON.stringify(a).includes('Check the samples.')),
            equal: JSON.stringify(a) === JSON.stringify(b),
            metadata: clean(a) === clean(b),
            camera: JSON.stringify(a) === JSON.stringify(c),
            ticks: a.map((x) => x.packet.tick),
            image: a[0].packet.images[0].png,
          })
        }
      return pairs
    },
    { setting, residents },
  )
  await mkdir('test-results/day/views', { recursive: true })
  for (const { image, ...check } of results) {
    console.log(check)
    assert.equal(check.equal, check.hidden)
    assert.ok(check.camera && check.metadata && check.private)
    if (check.custom) assert.deepEqual(check.words, ['Good morning.'])
    assert.equal(check.ticks.length, 2)
    await writeFile(
      'test-results/day/views/' +
        (check.custom ? 'workroom-' : '') +
        (check.hidden ? 'hidden' : 'visible') +
        '.png',
      Buffer.from(image.split(',')[1], 'base64'),
    )
  }
})
