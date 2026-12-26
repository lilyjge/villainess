import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const runs = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function crossing(sign, screen, delay = 0, redirect = false, dist = 3.4, shade = 10745532) {
        const trial = dayScene({ ...fixture, pacedSpeech: true })
        const s = trial.setup
        s.tables = []
        s.items = []
        s.panels = []
        Object.assign(s.people[0], { x: 13, z: -8.6, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.115 } })
        Object.assign(s.people[1], {
          x: 13,
          z: -8.6 - dist,
          yaw: (sign * Math.PI) / 2,
          fabric: shade,
        })
        if (screen)
          s.panels.push({
            x: screen === 1 ? 13 : 13.93,
            y: 0,
            z: -10.5,
            width: screen === 1 ? 7 : 0.87,
            height: 2.55,
            depth: 0.08,
            loss: 66,
          })
        const session = openShared(eyes, trial, {
          turns: [5, 1],
          intervalTicks: 60,
          decisionTicks: 299,
          coordinated: true,
          tracking: true,
          approach: true,
          openingOnly: true,
        })
        const reply = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 0.5 })
        const [observer, walker] = session.advance(0).arrivals
        const [p, q] = session.snapshot().people
        const requests = [observer],
          trail = []
        if (!observer.packet.actions.includes('watch')) throw Error('Missing watch')
        const aim = { action: 'watch', frame: 1, uv: [0.5, 0.5] }
        session.finishTurn(walker, reply({ action: 'walk', left: 0, forward: 2.25 }))
        if (delay) session.advance(delay)
        const result = session.finishTurn(
          observer,
          reply(aim, { volume: 'normal', text: 'Hello.' }),
        )
        for (let i = delay + 10; i <= 550; i += 10) {
          const pulse = session.advance(i)
          if (pulse.tick % 10 === 0) {
            eyes.stage.eyes(eyes.camera, p)
            const target = v(q.x, 1.24, q.z).project(eyes.camera)
            const signed = (x) => Math.round(x * 100) / 100
            trail.push([
              pulse.tick,
              signed(q.x),
              signed(target.x),
              signed(p.gaze.yaw),
              eyes.projections.tracker(p.id)?.status,
            ])
          }
          for (const e of pulse.arrivals) {
            requests.push(e)
            session.finishTurn(
              e,
              reply(
                redirect && requests.length === 2 ? { action: 'look', yaw: 0, pitch: 0 } : null,
              ),
            )
          }
          if (pulse.done) break
        }
        return { requests, result, trail }
      }
      const runs = []
      for (const args of [
        [0, 0],
        [0, 100],
        [1, 0],
        [2, 0],
        [0, 0, true],
        [0, 60, false, 4.3, 0x548e66],
        [0, 0, false, 2.6, 0x3f78bd],
      ]) {
        const [screen, delay, redirect] = args
        const a = crossing(1, ...args),
          b = crossing(-1, ...args)
        runs.push({
          screen,
          delay,
          redirect,
          left: a.trail,
          right: b.trail,
          first: a.result.result,
          same: JSON.stringify(a.requests) === JSON.stringify(b.requests),
          ticks: a.requests.map((e) => e.packet.tick),
          status: a.requests.map((e) => e.packet.personal.tracking),
        })
      }
      return runs
    },
    { setting, residents },
  )
  for (const r of runs) {
    const maximum = Math.max(...[...r.left, ...r.right].map((row) => Math.abs(row[2])))
    console.log(r.screen, r.delay, r.redirect, maximum, r.left.at(-1), r.right.at(-1), r.status)
    assert.equal(r.same, r.screen === 1)
    assert.equal(r.first.spoken, true)
    assert.equal(r.first.motion, r.screen === 1 ? 'rejected' : 'issued')
    if (r.screen === 1) {
      assert.deepEqual(r.ticks, [0, 60, 120, 180, 240])
      assert.ok(r.left.every((q) => q[3] === 0))
    } else if (r.screen === 2) {
      assert.equal(r.left.at(-1)[4], 'lost')
      assert.equal(r.right.at(-1)[4], 'finished')
      assert.ok(r.status.includes('lost'))
      assert.ok(Math.abs(r.left.at(-1)[2]) > 0.25)
    } else if (r.redirect) {
      assert.ok([...r.left, ...r.right].every((q) => q[0] < 90 || q[3] === 0))
      assert.equal(r.left.at(-1)[4], 'finished')
    } else {
      assert.ok(maximum < 0.125)
      assert.equal(r.left.at(-1)[4], 'finished')
      assert.equal(r.right.at(-1)[4], 'finished')
      assert.ok(r.left.at(-1)[3] < -0.38 && r.right.at(-1)[3] > 0.38)
    }
  }
})
