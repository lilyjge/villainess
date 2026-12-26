import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const cases = await page.evaluate(
    async (fixture) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { itemBase } = await import('/src/motion/body.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { paper, stone } = await import('/src/content/reach.ts')
      const { contactTick } = await import('/src/world/types.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      const run = (load, condition) => {
        const trial = dayScene({ ...fixture, pacedSpeech: true, timedOffers: true })
        const s = trial.setup
        s.items = [{ ...load, location: { owner: 'a', hand: 'right' } }]
        Object.assign(s.people[0], { x: 12.877, z: -9.76, gaze: { pitch: 0.64, yaw: -0.21 } })
        Object.assign(s.people[1], { x: 13.123, z: -10.84, gaze: { pitch: 0.64, yaw: -0.21 } })
        const hidden = condition === 'screen'
        if (hidden)
          s.panels.push({ x: 13, z: -10.492, y: 0, width: 3, depth: 0.026, height: 2.28, loss: 4 })
        const view = openShared(eyes, trial, {
          turns: [1, 2],
          decisionTicks: 334,
          intervalTicks: 300,
          coordinated: true,
          openingOnly: true,
        })
        const reply = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 1 })
        const [giver, first] = view.advance(0).arrivals
        const send = {
          extend: [-0.123, 1.2, 0.54],
          holdSeconds: condition === 'late' ? 5 : 8,
          hand: 'right',
          action: 'offer',
        }
        view.finishTurn(giver, reply(send, { volume: 'normal', text: 'Here.' }))
        view.finishTurn(first, reply(null))
        const [second] = view.advance(300).arrivals
        const state = view.snapshot()
        const receiver = state.people[1]
        eyes.stage.eyes(eyes.camera, receiver)
        // Aim at the exposed near edge of the held object. The choice
        // transmitted to the controller contains only a private frame and UV.
        const target = v(13 + load.width * 0.39, 1.2, -10.3 - load.depth * 0.31).project(
          eyes.camera,
        )
        const uv = hidden ? [0.5, 0.5] : [0.5 + target.x / 2, 0.5 - target.y / 2]
        const frame = second.packet.targets[0].frame
        const hit = eyes.projections.at(receiver.id, frame, uv)
        const at = v(13, 1.2, -10.3)
        const other = v(hit.x, hit.y, hit.z)
        const delayed = 465
        view.advance(delayed)
        const decision =
          condition === 'decline' ? null : { uv, frame, hand: 'right', action: 'accept' }
        view.finishTurn(second, reply(decision))
        function location(tick) {
          view.advance(tick)
          const state = view.snapshot()
          eyes.stage.pose(state)
          const grip = (id) => eyes.stage.rigs.get(id).world('Grip_R', v())
          return {
            base: itemBase(state.items[0], eyes.stage.rigs),
            from: grip('a').distanceTo(at),
            to: grip('b').distanceTo(other),
          }
        }
        const before = location(delayed + contactTick - 1)
        const after = location(delayed + contactTick)
        if (!view.advance(1200).done) throw Error('Unsettled handover')
        const { archive } = view.finish()
        const actions = archive.effects.filter((e) => e.kind === 'transfer')
        const fail = archive.effects.filter((e) => e.kind === 'fail').map((e) => e.why)
        return {
          request: JSON.stringify([first, second]),
          info: {
            load: load.id,
            condition,
            opening: second.packet.tick,
            hit,
            gripSeparation: at.distanceTo(other),
            jump: before.base.distanceTo(after.base),
            from: after.from,
            to: after.to,
            transfers: actions.map((e) => e.tick),
            fail,
            owner: view.snapshot().items[0].location.owner,
          },
        }
      }
      return ['take', 'screen', 'decline', 'late'].map((condition) => {
        const a = run(stone, condition),
          b = run(paper, condition)
        return { condition, same: a.request === b.request, results: [a.info, b.info] }
      })
    },
    { setting, residents },
  )
  console.log(JSON.stringify(cases))
  for (const trial of cases) {
    assert.equal(trial.same, trial.condition === 'screen')
    for (const c of trial.results) {
      assert.equal(c.opening, 300)
      if (trial.condition === 'take') {
        assert.equal(c.owner, 'b')
        assert.deepEqual(c.transfers, [538])
        assert.deepEqual(c.fail, [])
        assert.ok(c.jump < 0.002 && c.from < 0.002 && c.to < 0.002)
        if (c.load === 'slip') assert.ok(c.gripSeparation > 0.055)
      } else {
        assert.equal(c.owner, 'a')
        assert.deepEqual(c.transfers, [])
        if (trial.condition === 'late') assert.deepEqual(c.fail, ['no offer'])
      }
    }
  }
})
