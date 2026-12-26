import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  const cases = await page.evaluate(async () => {
    const { openShared } = await import('/src/agent/shared.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { court, cast } = await import('/src/day/room.ts')
    const { outerCourt, gallery } = await import('/src/content/storage.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const reply = (action) => ({ speech: null, action, reconsiderAfterSeconds: null })
    const run = (side, hidden = false, load = null) => {
      const trial = court(cast.slice(0, load ? 1 : 2))
      const w = trial.setup
      Object.assign(
        w.people[0],
        load
          ? { x: 1.28, z: 5.42, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.27 } }
          : { x: 0, z: 1.63, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.04 } },
      )
      const x = side * 1.08
      if (load) w.items = [{ ...load, location: w.items[0].location }]
      else Object.assign(w.people[1], { x, z: -1.45, yaw: 0, gaze: { yaw: 0, pitch: 0.02 } })
      if (hidden)
        w.panels.push({
          x: 0,
          y: 0,
          z: 0.24,
          width: 4,
          height: 3.2,
          depth: 0.1,
          loss: 35,
          finish: 'silk',
        })
      const trialRun = openShared(eyes, trial, {
        turns: w.people.map(() => 1),
        decisionTicks: 350,
        approach: true,
        openingOnly: true,
      })
      const [a, b] = trialRun.advance(0).arrivals
      const s = trialRun.snapshot(),
        p = s.people[0]
      eyes.stage.eyes(eyes.camera, p)
      // The test projects a known point. The request can supply only a pixel.
      const aim = eyes.camera.position.clone()
      if (load) aim.set(1.28, 1.015 + load.height, 3.54)
      else aim.set(x, 1.19, -1.45)
      aim.project(eyes.camera)
      const uv = hidden ? [0.5, 0.5] : [0.5 + aim.x * 0.5, 0.5 - aim.y * 0.5]
      const frame = a.packet.targets[0].frame,
        shortOf = load ? 0.64 : 1.0
      const hit = eyes.projections.at(p.id, frame, uv)
      if (!hit) throw Error('missing surface')
      if (b) trialRun.finishTurn(b, reply({ action: 'walk', left: -side * 0.85, forward: -1.24 }))
      // Give the observed person time to leave. The original surface stays fixed.
      trialRun.advance(206)
      const { result } = trialRun.finishTurn(a, reply({ action: 'approach', frame, uv, shortOf }))
      if (!trialRun.advance(900).done) throw Error('unsettled')
      const { archive } = trialRun.finish()
      const stop = Math.hypot(p.x - hit.x, p.z - hit.z)
      const error = Math.abs(stop - shortOf)
      const facing = Math.cos(Math.atan2(hit.x - p.x, hit.z - p.z) - p.yaw)
      const distanceMoved = b ? Math.hypot(s.people[1].x - x, s.people[1].z + 1.45) : 0
      return {
        x: p.x,
        hitZ: hit.z,
        error,
        facing,
        distanceMoved,
        issued: result.motion,
        fails: archive.effects.filter((e) => e.kind === 'fail'),
        packet: JSON.stringify(a),
      }
    }
    const visible = [run(-1), run(1)],
      behind = [run(-1, true), run(1, true)]
    const items = [run(0, false, gallery.object), run(0, false, outerCourt.object)]
    const compare = (pair) => pair[0].packet === pair[1].packet
    const same = compare(behind),
      different = !compare(visible)
    return {
      same,
      different,
      all: [...visible, ...behind, ...items].map(({ packet, ...test }) => test),
    }
  })
  console.log(cases)
  assert.ok(cases.same && cases.different)
  for (const [i, s] of cases.all.entries()) {
    assert.equal(s.issued, 'issued')
    assert.ok(s.error < 1e-6 && s.facing > 0.999)
    assert.deepEqual(s.fails, [])
    if (i < 4) assert.ok(s.distanceMoved > 1.1)
    if (i < 2) assert.ok(i === 0 ? s.x < -0.38 : s.x > 0.38)
    if (i >= 2 && i < 4) assert.ok(Math.abs(s.hitZ - 0.29) < 0.03)
    if (i >= 4) assert.ok(Math.abs(s.hitZ - 3.54) < 0.05)
  }
})
