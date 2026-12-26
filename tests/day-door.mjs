import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
await visualWorker(async (page) => {
  const result = await page.evaluate(
    async ({ setting, residents }) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const run = (color, move, fine) => {
        const trial = dayScene({ setting, residents: residents.slice(0, 1), pacedSpeech: true })
        const s = trial.setup
        if (fine) s.joinery = true
        const at = { x: 13, y: 1.015, z: -11.3 }
        Object.assign(s.people[0], { x: 13.24, z: -9.54, gaze: { yaw: 0.51, pitch: 0.55 } })
        s.tables[0].z = at.z
        Object.assign(s.items[0], { location: { at }, color })
        s.panels.push({
          x: 13,
          z: -10,
          y: 0,
          width: 0.9,
          height: 2.6,
          depth: 0.06,
          loss: 46,
          finish: 'lattice',
          rail: { closed: 13, opened: 13.8, ...(fine ? { pull: 0.08 } : {}) },
        })
        const view = openShared(eyes, trial, {
          turns: [6],
          decisionTicks: 960,
          intervalTicks: 180,
          coordinated: true,
          openingOnly: true,
        })
        const requests = [],
          aims = []
        let start = Infinity
        const approx = () => {
          const state = view.snapshot(),
            p = state.people[0]
          const patch = p.active?.contactAt
          if (!patch) return
          eyes.stage.pose(state)
          const grip = eyes.stage.rigs.get(p.id).world('Grip_R', v())
          const real = eyes.stage.screens.at(-1)
          if (real.position.x !== state.panels.at(-1).x) throw Error('panel pose')
          return grip.distanceTo(v(patch.x, patch.y, patch.z))
        }
        const errors = []
        for (;;) {
          const next = view.advance(1200)
          for (const event of next.arrivals) {
            const { packet } = event
            const now = packet.tick
            const state = view.snapshot(),
              p = state.people[0]
            requests.push(event)
            let action = null
            if (move && (now === 0 || now === 360)) {
              eyes.stage.eyes(eyes.camera, p)
              const spot = v(now ? 13.76 : 12.96, 1.22, -9.97).project(eyes.camera)
              const uv = [0.5 + spot.x / 2, 0.5 - spot.y / 2]
              const frame = packet.targets[0].frame
              const hit = eyes.projections.at(p.id, frame, uv)
              aims.push([frame, uv, hit])
              action = { action: now ? 'close' : 'open', uv, frame, hand: 'right' }
              start = now
            } else if (now === 180 || now === 720) {
              action = { action: 'look', yaw: now === 180 ? -47 : 16, pitch: now === 180 ? 30 : 14 }
            }
            view.finishTurn(event, { action, speech: null, reconsiderAfterSeconds: 3 })
            if (start === now) {
              for (const age of [82, 91, 103, 124, 132]) {
                view.advance(start + age)
                errors.push(approx())
              }
            }
          }
          if (next.done) break
        }
        const { archive } = view.finish()
        return {
          requests,
          aims,
          errors,
          doors: archive.effects.filter((e) => e.kind === 'door').map((e) => [e.open, e.tick]),
          history: archive.effects.filter((e) => e.kind === 'panel').length,
          fails: archive.effects.filter((e) => e.kind === 'fail'),
          last: view.snapshot().panels.at(-1).x,
        }
      }
      const pair = (move, fine) => {
        const a = run(0xff1010, move, fine),
          b = run(0x0063ee, move, fine)
        const { requests, ...rest } = a
        return {
          move,
          fine,
          ticks: requests.map((e) => e.packet.tick),
          match: requests.map((e, i) => JSON.stringify(e) === JSON.stringify(b.requests[i])),
          sameImage: requests.map(
            (e, i) => e.packet.images.at(-1).png === b.requests[i].packet.images.at(-1).png,
          ),
          ...rest,
        }
      }
      return [false, true].flatMap((fine) => [pair(true, fine), pair(false, fine)])
    },
    { setting, residents },
  )
  console.log(JSON.stringify(result))
  for (const c of result) {
    assert.deepEqual(c.fails, [])
    assert.deepEqual(c.ticks, [0, 180, 360, 540, 720, 900])
    assert.equal(c.last, 13)
    assert.equal(c.match[0], true)
    if (c.move) {
      assert.equal(c.history, 120)
      assert.deepEqual(c.doors, [
        [true, 133],
        [false, 493],
      ])
      assert.deepEqual(
        c.doors.map((d) => d[0]),
        [true, false],
      )
      assert.equal(c.sameImage[1], false)
      assert.equal(c.sameImage.at(-1), true)
      assert.ok(c.errors.length === 10 && c.errors.every((n) => Number.isFinite(n) && n <= 0.002))
    } else {
      assert.ok(c.match.every(Boolean))
      assert.equal(c.history, 0)
    }
  }
})
