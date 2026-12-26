import { visualWorker } from '../scripts/visual-worker.mjs'
import assert from 'node:assert/strict'
import { places } from './fixtures/sightlines.mjs'

await visualWorker(async (page) => {
  const results = await page.evaluate(async (places) => {
    const { World } = await import('/src/world/world.ts')
    const { dayScene, cast } = await import('/src/day/room.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { BriefMotion } = await import('/src/perception/brief-motion.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const rows = []
    for (const [i, [place, x, z, u, v]] of places.entries()) {
      const trial = dayScene({
        residents: cast.slice(0, 2),
        northHall: true,
        bench: true,
        screens: true,
        socialGaze: 'motion',
        balanced: true,
        eyeHead: true,
        planted: true,
        responsive: true,
      })
      const yaw = Math.atan2(x - u, z - v)
      for (const [move, deg, offset = 0] of [
        ['pitch', 9],
        ['pitch', 14],
        ['yaw', 11],
        ['roll', 13],
        ['still', 0],
        ['speak', 0],
        ['pitch', 11, Math.PI],
        ['pitch', 11, 0.6],
        ['bow', 0],
        ['read', 0],
        ['yaw', -9],
        ['still', 0, 3.1],
        ['turn', 0],
        ['observer', 0],
        ['side', 0],
        ['smile', 0],
      ]) {
        const setup = trial.setup
        Object.assign(setup.people[0], {
          x,
          z,
          yaw: yaw + Math.PI + (i % 2 ? 0.137 : -0.09) + offset,
          gaze: { yaw: 0, pitch: 0.07 },
        })
        Object.assign(setup.people[1], {
          x: u,
          z: v,
          yaw: yaw + (i % 2 ? 0.11 : -0.08),
          gaze: { yaw: 0, pitch: 0.075 },
        })
        const w = new World(setup),
          s = w.state,
          [a, b] = s.people
        eyes.arrange(s)
        eyes.projections.enableSpeechMotion([b.id])
        if (move === 'speak') w.say(a.id, { text: 'Hello, how have you been?', volume: 'normal' })
        else if (move === 'bow') w.enqueue(a.id, { action: 'bow', lowerEyes: true })
        else if (move === 'read') w.fixate(a.id, { yaw: 0, pitch: 0.52 }, 55)
        else if (move === 'smile')
          w.express(a.id, { smile: 0.7, lift: 0.3, knit: 0, widen: 0.2, holdSeconds: 0.48 })
        else if (move === 'turn') w.enqueue(a.id, { action: 'turn', yaw: a.yaw + 1.4 })
        else if (move === 'observer') w.fixate(b.id, { yaw: 0.43, pitch: 0.06 }, 30)
        else if (move === 'side') w.gesture(a.id, { axis: 'roll', degrees: -10, cycles: 1 })
        else if (deg !== 0) w.gesture(a.id, { axis: move, degrees: deg, cycles: 1 })
        const measures = []
        const detector = new BriefMotion()
        for (let t = 0; t <= 70; t += 10) {
          w.advance(t - s.tick)
          const sector = { heading: b.yaw + b.gaze.yaw, side: 0, headroom: true }
          eyes.listen(s, b, sector)
          const found = eyes.projections.briefMotion(b.id, t, t, sector.heading, detector)
          if (found) measures.push(found.cue)
        }
        rows.push({ i, move, deg, offset, m: measures.map((m) => m.pattern) })
      }
    }
    return rows
  }, places)
  const summary = {}
  for (const row of results) {
    const k = row.move + ' ' + row.deg + ' ' + row.offset.toFixed(2)
    const g = (summary[k] ??= { down: 0, sweep: 0, miss: [] })
    if (!row.m.length) g.miss.push(row.i)
    g.down += row.m.filter((m) => m === 'down and back').length
    g.sweep += row.m.filter((m) => m === 'side to side').length
  }
  console.table(summary)
  const direct = results.filter((r) => !r.offset && (r.move === 'pitch' || r.move === 'yaw'))
  assert.equal(direct.length, 40)
  assert.ok(direct.filter((r) => r.m.length === 1).length >= 30)
  for (const row of direct)
    assert.ok(row.m.every((m) => m === (row.move === 'pitch' ? 'down and back' : 'side to side')))
  for (const row of results.filter((r) => !direct.includes(r) && r.offset !== 0.6))
    assert.equal(row.m.length, 0, JSON.stringify(row))
})
