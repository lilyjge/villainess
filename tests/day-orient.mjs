import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const results = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const rad = Math.PI / 180
      function run(sign, degrees, metres, behind, deliberate, enabled) {
        const t = dayScene({ ...fixture, pacedSpeech: true, socialGaze: enabled })
        const s = t.setup
        s.items = []
        s.tables = []
        s.panels = []
        const [a, b] = s.people
        const theta = sign * degrees * rad
        Object.assign(a, { x: 13, z: -8.6, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.014 } })
        Object.assign(b, {
          x: 13 - Math.sin(theta) * metres,
          z: -8.6 - Math.cos(theta) * metres,
          yaw: theta,
          fabric: 0x66b87c,
        })
        if (behind)
          s.panels.push({ x: 13, y: 0, z: -9.2, width: 7.8, height: 2.7, depth: 0.06, loss: 1 })
        const session = openShared(eyes, t, {
          turns: [4, 1],
          decisionTicks: 210,
          intervalTicks: 60,
          coordinated: true,
          openingOnly: true,
          tracking: true,
          glimpses: true,
        })
        const requests = [],
          inputs = [],
          poses = [],
          updates = [],
          words = []
        const toDegrees = (v) => Math.round((v / rad) * 10) / 10
        let patch, alignment
        for (let now = 0; now <= 360; now += 10) {
          const pulse = session.advance(now)
          const [listener, speaker] = session.snapshot().people
          if (listener.glance?.patch && !patch) patch = [pulse.tick, listener.glance.patch.y]
          poses.push([pulse.tick, toDegrees(listener.gaze.yaw), toDegrees(listener.gaze.pitch)])
          for (const frame of pulse.eyeMovements ?? []) updates.push(frame.tick)
          for (const sample of pulse.samples[0]) {
            inputs.push(sample)
            if (sample.words) words.push([sample.words, sample.bearing])
          }
          if (pulse.tick === 80) {
            eyes.stage.eyes(eyes.camera, listener)
            const point = v(speaker.x, 1.58, speaker.z).project(eyes.camera)
            alignment = [point.x, point.y].map((v) => Math.round(v * 1000) / 1000)
          }
          for (const event of pulse.arrivals) {
            if (!event.seat) requests.push(event)
            session.finishTurn(event, {
              action:
                deliberate && event.packet.tick === 60
                  ? { action: 'look', yaw: 0, pitch: 15 }
                  : null,
              reconsiderAfterSeconds: 1,
              speech: event.seat ? { text: 'Hi.', volume: 'normal' } : null,
            })
          }
          if (pulse.done) break
        }
        session.finish()
        return { requests, inputs, words, poses, updates, patch, alignment }
      }
      const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
      const cases = []
      for (const [angle, range, behind = false, deliberate = false, enabled = true] of [
        [22, 1.3],
        [22, 2.6],
        [22, 4],
        [32, 3.5],
        [51, 2.75],
        [69, 2.85],
        [22, 1.3, true],
        [22, 4, true],
        [22, 2.6, false, true],
        [22, 2.6, false, false, false],
      ]) {
        const a = run(1, angle, range, behind, deliberate, enabled)
        const b = run(-1, angle, range, behind, deliberate, enabled)
        cases.push({
          angle,
          range,
          behind,
          deliberate,
          enabled,
          aligned: [a.alignment, b.alignment],
          updates: [a.updates, b.updates],
          patches: [a.patch, b.patch],
          sameInputs: same(a.inputs, b.inputs),
          sameRequests: same(a.requests, b.requests),
          samePose: same(a.poses, b.poses),
          ticks: a.requests.map((e) => e.packet.tick),
          words: [a.words, b.words],
          poses: a.poses.filter((p) => [20, 40, 80, 100, 150].includes(p[0])),
        })
      }
      return cases
    },
    { residents, setting },
  )
  for (const r of results) console.log(JSON.stringify(r))
  for (const r of results) {
    assert.equal(r.sameRequests, r.behind)
    assert.equal(r.sameInputs, r.behind)
    assert.deepEqual(r.ticks, [0, 60, 120, 180])
    assert.equal(r.words[0][0][0], 'Hi.')
    assert.equal(r.words[1][0][0], 'Hi.')
    assert.deepEqual(r.poses[0], [20, 0, 0.8])
    if (r.behind || !r.enabled) {
      assert.ok(r.samePose)
      assert.deepEqual(r.updates, [[], []])
      assert.deepEqual(r.words[0], r.words[1])
      assert.ok(r.patches.every((p) => !p))
    } else {
      assert.ok(!r.samePose)
      for (const [i, patch] of r.patches.entries()) {
        assert.ok(patch && patch[0] >= 30 && patch[0] <= 70)
        assert.deepEqual(r.updates[i], [patch[0]])
      }
      if (r.deliberate) assert.deepEqual(r.poses[2], [80, 0, 15])
      else
        for (const [x, y] of r.aligned) {
          assert.ok(Math.abs(x) < 0.2)
          assert.ok(Math.abs(y) < 0.16)
        }
    }
  }
})
