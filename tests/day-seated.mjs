// Aim using a frame and a UV. Hold voice, decision times and the other
// observer's background fixed, then interpose a real screen.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }
const dir = 'test-results/day/views/'
await mkdir(dir, { recursive: true })
await visualWorker(async (page) => {
  const { checks, shots } = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { World } = await import('/src/world/world.ts')
      const { Viewer } = await import('/src/viewer.ts')
      const model = (await loadModel('/models/consort-day.glb')).scene
      const eyes = new Eyes(model),
        shots = {},
        checks = []
      const canvas = document.createElement('canvas')
      canvas.style = 'position:fixed;inset:0;width:810px;height:800px'
      document.body.append(canvas)
      const viewer = new Viewer(canvas, model)
      function run(h, covered, sit) {
        const trial = dayScene({ ...fixture, pacedSpeech: true })
        const s = trial.setup
        s.tables = [
          { x: 13, z: -10.3, width: h === 0.4 ? 0.54 : 1.54, depth: 0.48, y: 0, height: h },
        ]
        s.items = []
        Object.assign(s.people[0], {
          x: 13,
          z: -9.684,
          yaw: Math.PI,
          gaze: { yaw: 0, pitch: 1.03 },
        })
        Object.assign(s.people[1], { x: 13, z: -8, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.19 } })
        if (covered)
          s.panels.push({ x: 13, y: 0, z: -8.86, width: 4, height: 2.46, depth: 0.04, loss: 4 })
        const view = openShared(eyes, trial, {
          turns: [3, 3],
          intervalTicks: 240,
          decisionTicks: 499,
          coordinated: true,
          seating: true,
          openingOnly: true,
        })
        const reply = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 0.1 })
        const [actor, witness] = view.advance(0).arrivals
        const self = view.snapshot().people[0]
        eyes.stage.eyes(eyes.camera, self)
        const target = v(13, h, -10.3).project(eyes.camera)
        const uv = [0.5 + target.x / 2, 0.5 - target.y / 2]
        const frame = actor.packet.targets[0].frame
        const hit = eyes.projections.at(self.id, frame, uv)
        if (!actor.packet.actions.includes('sit') || !actor.packet.actions.includes('stand'))
          throw Error('Missing commands')
        const seen = [witness]
        const speak = { text: 'Good morning.', volume: 'normal' }
        view.finishTurn(actor, reply(sit ? { action: 'sit', frame, uv } : null, speak))
        view.finishTurn(witness, reply(null))
        const [second, observer] = view.advance(240).arrivals
        seen.push(observer)
        eyes.stage.eyes(eyes.camera, self)
        const seatedEye = eyes.camera.position.y
        const saved = new World({ state: view.snapshot(), events: [] })
        if (!covered && sit) {
          const state = saved.state
          viewer.arrange(state)
          for (const mode of ['figure', 'portrait']) {
            viewer.frame(mode, state, 0)
            viewer.draw(state, 0, 0.1, true)
            const head = viewer.stage.rigs
              .get(self.id)
              .world('Head', v())
              .project(viewer.lens.camera)
            if (Math.abs(head.y) > 0.91 || Math.abs(head.x) > 0.75)
              throw Error('Lost the seated subject')
            shots['sit-' + mode + '-' + h] = canvas.toDataURL('image/jpeg', 0.96)
          }
          shots['sit-aim-' + h] = actor.packet.images.at(-1).png
          shots['sit-eyes-' + h] = second.packet.images.at(-1).png
        }
        view.finishTurn(second, reply({ action: 'stand' }))
        view.finishTurn(observer, reply(null))
        const [final, other] = view.advance(480).arrivals
        seen.push(other)
        eyes.stage.eyes(eyes.camera, self)
        const stood = eyes.camera.position.y
        view.finishTurn(final, reply(null))
        view.finishTurn(other, reply(null))
        if (!view.advance(900).done) throw Error('Still moving')
        const { archive } = view.finish()
        const fail = archive.effects.filter((e) => e.kind === 'fail').map((e) => e.why)
        return {
          history: JSON.stringify(seen),
          info: {
            h,
            covered,
            uv,
            hit,
            fail,
            seatedEye,
            stood,
            posture: second.packet.self.posture,
            final: final.packet.self.posture,
            self: second.packet.self,
          },
        }
      }
      for (const h of [0.4, 0.51])
        for (const covered of [false, true]) {
          const trial = run(h, covered, true)
          const control = run(h, covered, false)
          checks.push({ ...trial.info, equal: trial.history === control.history })
        }
      return { checks, shots }
    },
    { setting, residents },
  )
  for (const [name, data] of Object.entries(shots)) {
    const jpg = data.startsWith('data:image/jpeg')
    await writeFile(
      dir + name + (jpg ? '.jpg' : '.png'),
      Buffer.from(data.split(',').at(-1), 'base64'),
    )
  }
  console.log(JSON.stringify(checks))
  for (const m of checks) {
    assert.deepEqual(m.fail, [])
    assert.ok(Math.abs(m.hit.y - m.h) < 0.001)
    assert.equal(m.posture, 'seated')
    assert.equal(m.final, undefined)
    assert.ok(m.stood - m.seatedEye > 0.33)
    assert.equal(m.equal, m.covered)
    assert.ok(!('surface' in m.self))
  }
})
