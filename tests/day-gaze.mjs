import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  const results = await page.evaluate(async () => {
    const { openShared } = await import('/src/agent/shared.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { court, cast } = await import('/src/day/room.ts')
    const { gallery, outerCourt } = await import('/src/content/storage.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const answer = (action, speech = null) => ({ action, speech, reconsiderAfterSeconds: 0.5 })
    function run(load, covered = false) {
      const trial = court(cast.slice(0, 2))
      const s = trial.setup
      s.pacedSpeech = true
      s.items = [{ ...load, location: s.items[0].location }]
      const { at } = s.items[0].location
      if (covered) {
        // A small fixed upright screen between the observer and the object.
        Object.assign(s.people[1], { z: 4.38, gaze: { yaw: 0, pitch: 0.55 } })
        s.panels.push({ x: 1.28, y: 0, z: 3.87, width: 2.8, height: 2.45, depth: 0.06, loss: 3 })
      }
      const session = openShared(eyes, trial, {
        turns: [1, 4],
        decisionTicks: 210,
        intervalTicks: 30,
        approach: true,
        openingOnly: true,
        coordinated: true,
      })
      const [other, actor] = session.advance(0).arrivals
      const person = session.snapshot().people[1]
      eyes.stage.eyes(eyes.camera, person)
      const pos = eyes.camera.position
        .clone()
        .set(at.x, at.y + load.height, at.z)
        .project(eyes.camera)
      const uv = covered ? [0.5, 0.5] : [0.5 + pos.x / 2, 0.5 - pos.y / 2]
      const frame = actor.packet.targets[0].frame
      const requests = [actor]
      session.finishTurn(other, answer(null, { volume: 'normal', text: 'Here.' }))
      session.finishTurn(actor, answer({ action: 'reach', hand: 'right', uv, frame }))
      const response = session.advance(100).arrivals[0]
      requests.push(response)
      const gaze = person.gaze
      const command = person.active?.command.action
      const target = person.fixation?.target
      session.finishTurn(
        response,
        answer({ action: 'look', yaw: 40, pitch: 7 }, { volume: 'normal', text: 'One moment.' }),
      )
      while (true) {
        const next = session.advance(340)
        for (const event of next.arrivals) {
          requests.push(event)
          session.finishTurn(event, answer(null))
        }
        if (next.done) break
      }
      const { archive } = session.finish()
      return {
        requests,
        target,
        command,
        gaze,
        transfers: archive.effects.filter((e) => e.kind === 'transfer').map((e) => e.tick),
        cancel: archive.effects.some((e) => e.kind === 'cancel'),
      }
    }
    const result = []
    for (const covered of [false, true]) {
      const a = run(gallery.object, covered),
        b = run(outerCourt.object, covered)
      const left = a.requests
      result.push({
        covered,
        sameRequests: JSON.stringify(left) === JSON.stringify(b.requests),
        samePoint: JSON.stringify(a.target) === JSON.stringify(b.target),
        hands: [a.transfers, b.transfers],
        cancel: a.cancel || b.cancel,
        action: a.command,
        ticks: left.map((e) => e.packet.tick),
        gaze: left.map((e) => e.packet.personal.gazeDegrees),
        text: left.flatMap((e) => e.packet.sensations.filter((s) => s.words).map((s) => s.words)),
      })
    }
    return result
  })
  for (const r of results) {
    console.log(r)
    assert.equal(r.sameRequests, r.covered)
    assert.equal(r.samePoint, r.covered)
    assert.deepEqual(r.hands, r.covered ? [[], []] : [[73], [73]])
    assert.equal(r.cancel, false)
    assert.equal(r.action, 'reach')
    assert.deepEqual(r.ticks, [0, 30, 60, 90])
    assert.deepEqual(r.gaze[2], { yaw: 40, pitch: 7 })
    assert.deepEqual(r.text, ['Here.'])
  }
})
