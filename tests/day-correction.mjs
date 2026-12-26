import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import setting from './fixtures/workroom.json' with { type: 'json' }
import residents from './fixtures/workers.json' with { type: 'json' }

await visualWorker(async (page) => {
  const cases = await page.evaluate(
    async ({ fixture, full }) => {
      const { openShared } = await import('/src/agent/shared.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { itemBase } = await import('/src/motion/body.ts')
      const { dayScene } = await import('/src/day/room.ts')
      const { stone, paper } = await import('/src/content/reach.ts')
      const { contactTick } = await import('/src/world/types.ts')
      const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
      function run(
        load,
        delta,
        delay,
        {
          enabled: guidedReach = true,
          hidden = false,
          offerAt = 0,
          decline = false,
          late = false,
        } = {},
      ) {
        const handover = offerAt > 0
        const trial = dayScene({
          ...fixture,
          pacedSpeech: true,
          timedOffers: true,
          planted: true,
          balanced: true,
          interoception: true,
          eyeHead: true,
          lowReach: true,
          leanReach: true,
          gatherSleeves: true,
          followHand: true,
          contactRoutes: true,
          carryLoads: true,
        })
        const s = trial.setup
        const origin = { x: 13, y: 1.015, z: -10.3 }
        s.items = [{ ...load, location: handover ? { owner: 'a', hand: 'right' } : { at: origin } }]
        Object.assign(s.people[0], {
          x: 12.877,
          z: -9.76,
          gaze: { yaw: -0.21, pitch: handover ? 0.64 : 0.83 },
        })
        Object.assign(s.people[1], {
          x: 13.123,
          z: -10.84,
          gaze: { yaw: -0.21, pitch: handover ? 0.64 : 0.83 },
        })
        if (hidden)
          s.panels.push({ x: 13, z: -10.45, y: 0, width: 3, depth: 0.02, height: 2.28, loss: 70 })
        const session = openShared(eyes, trial, {
          turns: [1, 2],
          intervalTicks: handover ? 305 : 230,
          decisionTicks: late ? 601 : 352,
          openingOnly: true,
          slide: true,
          tracking: true,
          coordinated: true,
          guidedReach,
        })
        const answer = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 1 })
        const [a, b] = session.advance(0).arrivals
        const [giver, receiver] = session.snapshot().people
        // Only the test operator uses the known geometry to set up the
        // crosshairs. Each decision delivers just frame, hand and UV.
        function aim(p, arrival, side) {
          eyes.stage.eyes(eyes.camera, p)
          const pt = v(
            origin.x,
            origin.y + load.height,
            origin.z + side * load.depth * 0.27,
          ).project(eyes.camera)
          return {
            frame: arrival.packet.targets[0].frame,
            uv: [0.5 + pt.x / 2, 0.5 - pt.y / 2],
            hand: 'right',
          }
        }
        const push = handover
          ? {
              action: 'offer',
              extend: [-0.123, 1.2, 0.54],
              holdSeconds: late ? 5 : 8,
              hand: 'right',
            }
          : delta
            ? { ...aim(giver, a, 1), action: 'slide', shift: [delta, 0] }
            : null
        let route = b,
          take = { ...aim(receiver, b, -1), action: 'reach' }
        const requests = [b]
        session.finishTurn(a, answer(push, { volume: 'normal', text: 'Here.' }))
        let tick = 0,
          done = false
        function to(t) {
          while (!done && tick < t) {
            const p = session.advance(t)
            tick = p.tick
            done = p.done
            for (const r of p.arrivals) {
              requests.push(r)
              session.finishTurn(r, answer(null))
            }
          }
        }
        if (handover) {
          to(offerAt - 1)
          session.observe(b)
          const next = session.advance(offerAt)
          tick = next.tick
          route = next.arrivals[0]
          if (!route) throw Error('No view at ' + tick)
          requests.push(route)
          const s = session.snapshot()
          eyes.stage.pose(s)
          eyes.stage.eyes(eyes.camera, receiver)
          const q = itemBase(s.items[0], eyes.stage.rigs)
            .add(v(load.width * 0.39, load.height, -load.depth * 0.31))
            .project(eyes.camera)
          take = {
            action: 'accept',
            hand: 'right',
            frame: route.packet.targets[0].frame,
            uv: hidden ? [0.5, 0.5] : [0.5 + q.x / 2, 0.5 - q.y / 2],
          }
        }
        const firstAim = eyes.projections.at(receiver.id, take.frame, take.uv)
        to(delay)
        session.finishTurn(route, answer(decline ? null : take))
        const tracker = eyes.projections.tracker(receiver.id)
        const guide = tracker.reaching
        let maxStep = 0,
          last,
          drift = 0,
          prevGrip,
          gripStep = 0,
          gripError,
          poses = 0
        for (let i = 1; i <= contactTick; i++) {
          to(delay + i)
          const state = session.snapshot()
          const p = state.people[1],
            a = p.active ?? p.recovery?.active
          const at = a?.contactAt ?? a?.command.at
          if (!at) continue
          const aim = v(at.x, at.y, at.z)
          if (last) maxStep = Math.max(maxStep, last.distanceTo(aim))
          last = aim
          drift = Math.max(drift, aim.distanceTo(firstAim))
          eyes.stage.pose(state)
          const grip = eyes.stage.rigs.get(p.id).world('Grip_R', v())
          poses++
          if (prevGrip) gripStep = Math.max(gripStep, prevGrip.distanceTo(grip))
          prevGrip = grip
          if (i === contactTick) gripError = grip.distanceTo(aim)
        }
        to(1200)
        const { archive } = session.finish()
        const shifts = archive.effects.filter((e) => e.kind === 'shift')
        const transfers = archive.effects.filter((e) => e.kind === 'transfer')
        return {
          load: load.id,
          delta,
          delay,
          guidedReach,
          hidden,
          guide,
          maxStep,
          drift,
          shifts: shifts.length,
          poses,
          gripStep,
          gripError,
          offerAt,
          decline,
          late,
          transfers: transfers.map((e) => e.tick),
          fail: archive.effects.filter((e) => e.kind === 'fail').map((e) => e.why),
          requests: JSON.stringify(requests),
          owner: session.snapshot().items[0].location.owner,
        }
      }
      const results = []
      function collect(...runs) {
        const same = runs.length === 2 ? runs[0].requests === runs[1].requests : undefined
        for (const { requests, ...details } of runs) results.push({ ...details, same })
      }
      if (full) {
        for (const [i, color] of [
          0x587eb5, 0x753215, 0xfffef0, 0xc9330b, 0x659e56, 0xecd777, 0x303136, 0xdcb582,
        ].entries()) {
          const load = {
            ...(i % 2 ? paper : stone),
            color,
            id: 'object' + i,
            width: 0.08 + (i % 4) * 0.026,
            depth: 0.068 + (i % 3) * 0.018,
            height: i % 2 ? 0.012 : 0.048,
          }
          const span = [0.125, 0.165, 0.195, 0.23][i % 4]
          for (const delta of [0, span, -span]) {
            collect(run(load, delta, [64, 86, 121][(i + 1) % 3]))
          }
        }
      }
      const modes = [{}, { enabled: false }, { hidden: true }]
      for (const load of [stone, paper]) {
        for (const delay of full ? [58, 95, 140] : [58, 140]) {
          collect(run(load, 0, delay))
          for (const mode of modes)
            collect(...[-0.18, 0.18].map((delta) => run(load, delta, delay, mode)))
        }
      }
      for (const offerAt of full ? [20, 30, 40, 50, 60] : [30, 50]) {
        const checks = offerAt === 50 ? [...modes, { decline: true }, { late: true }] : modes
        for (const mode of checks)
          collect(
            ...[stone, paper].map((load) =>
              run(load, 0, mode.late ? 385 : 180, { ...mode, offerAt }),
            ),
          )
      }
      return results
    },
    { fixture: { setting, residents }, full: process.argv.includes('--full') },
  )
  const results = {}
  for (const r of cases) {
    const kind = r.offerAt
      ? 'offer'
      : !r.delta
        ? 'still'
        : r.same === undefined
          ? 'varied'
          : 'slide'
    const condition = r.hidden
      ? 'screen'
      : r.late
        ? 'late'
        : r.decline
          ? 'decline'
          : !r.guidedReach
            ? 'fixed'
            : 'guided'
    const score = (results[kind + ' ' + condition] ??= { trials: 0, taken: 0 })
    score.trials++
    if (r.same !== undefined) assert.equal(r.same, r.hidden)
    assert(r.maxStep <= 0.014001)
    if (r.delta) assert.equal(r.shifts, 40)
    if (r.hidden || !r.guidedReach || kind === 'still') assert.equal(r.drift, 0)
    if (r.transfers.length) {
      score.taken++
      assert.equal(condition, 'guided')
      assert.equal(r.owner, 'b')
      assert.deepEqual(r.transfers, [r.delay + 73])
      assert.deepEqual(r.fail, [])
      assert.ok(r.gripError < 0.002)
    } else {
      assert.notEqual(kind, 'still')
      if (r.offerAt) assert.equal(r.owner, 'a')
      if (r.decline) assert.equal(r.guide, false)
    }
  }
  const success = cases.filter((r) => r.transfers.length)
  const maxMm = (rs, key) => Number((1000 * Math.max(...rs.map((r) => r[key]))).toFixed(2))
  console.log(
    JSON.stringify({
      results,
      poses: cases.reduce((sum, r) => sum + r.poses, 0),
      maxAimStepMm: maxMm(cases, 'maxStep'),
      maxGripStepMm: maxMm(cases, 'gripStep'),
      maxContactErrorMm: maxMm(success, 'gripError'),
      misses: cases
        .filter((r) => r.guidedReach && !r.decline && !r.hidden && !r.late && !r.transfers.length)
        .map((r) => [r.load, r.delta, r.offerAt || r.delay, r.fail]),
    }),
  )
  assert(maxMm(cases, 'gripStep') < 35)
  for (const [key, score] of Object.entries(results))
    if (key.endsWith('guided')) assert(score.taken >= 0.75 * score.trials)
})
