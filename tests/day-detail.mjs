import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'

await visualWorker(async (page) => {
  const { tests, shots } = await page.evaluate(async () => {
    const { openShared } = await import('/src/agent/shared.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const { court, cast } = await import('/src/day/room.ts')
    const { gallery, outerCourt } = await import('/src/content/storage.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    const answer = (action = null, speech = null) => ({
      action,
      speech,
      reconsiderAfterSeconds: 0.5,
    })
    const run = (load, covered, fine, stale = false) => {
      const trial = court(cast.slice(0, 2), true, true, true)
      const s = trial.setup
      s.pacedSpeech = true
      s.items = [{ ...load, location: s.items[0].location }]
      const at = s.items[0].location.at
      if (covered) {
        Object.assign(s.people[1], { z: 4.38, gaze: { yaw: 0, pitch: 0.55 } })
        s.panels.push({ x: 1.28, z: 3.87, y: 0, width: 2.8, depth: 0.06, height: 2.45, loss: 3 })
      }
      const view = openShared(eyes, trial, {
        turns: [2, 3],
        intervalTicks: 30,
        decisionTicks: 95,
        openingOnly: true,
        detailOnRequest: fine,
      })
      const [witness, actor] = view.advance(0).arrivals
      const requests = [actor],
        third = [witness]
      view.finishTurn(witness, answer(null, { volume: 'normal', text: 'Here.' }))
      const due = view.observe(actor)
      const fresh = view.advance(due)
      const next = fresh.arrivals[0]
      const second = view.snapshot().people[1]
      eyes.stage.eyes(eyes.camera, second)
      const uvPoint = eyes.camera.position
        .clone()
        .set(at.x, at.y + load.height, at.z)
        .project(eyes.camera)
      const uv = covered ? [0.5, 0.5] : [0.5 + uvPoint.x / 2, 0.5 - uvPoint.y / 2]
      requests.push(next)
      const frame = stale ? actor.packet.targets[0].frame : next.packet.targets[0].frame
      const result = view.finishTurn(next, answer({ action: 'reach', frame, uv, hand: 'right' }))
      while (true) {
        const step = view.advance(400)
        for (const q of step.arrivals) {
          ;(q.seat === 1 ? requests : third).push(q)
          view.finishTurn(q, answer())
        }
        if (step.done) break
      }
      const { archive } = view.finish()
      return {
        due,
        requests,
        third,
        result: result.result.motion,
        transfers: archive.effects.filter((a) => a.kind === 'transfer').map((e) => e.tick),
      }
    }
    const tests = [],
      shots = {}
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b)
    const frame = (q, i) => q.requests[i].packet.images.at(-1)
    for (const hidden of [true, false]) {
      const a = run(gallery.object, hidden, true)
      const b = run(outerCourt.object, hidden, true)
      const c = run(gallery.object, hidden, false)
      const bad = run(gallery.object, hidden, true, true)
      const small = frame(c, 1),
        large = frame(a, 1)
      tests.push({
        hidden,
        ticks: a.requests.map((q) => q.packet.tick),
        resolutions: a.requests.map((q) => q.packet.images.at(-1).width),
        targets: a.requests.map((q) => q.packet.targets.map((t) => t.frame)),
        fineBytes: atob(large.png.split(',')[1]).length,
        normalBytes: atob(small.png.split(',')[1]).length,
        same: same(a.requests, b.requests),
        opening: same(a.requests[0], c.requests[0]),
        other: same(a.third, c.third),
        results: [a.transfers, b.transfers, c.transfers, bad.transfers],
        stale: bad.result,
      })
      if (!hidden) Object.assign(shots, { small: small.png, fine: large.png })
    }
    return { tests, shots }
  })
  console.log(JSON.stringify(tests))
  const dir = 'test-results/day/views/'
  await mkdir(dir, { recursive: true })
  for (const [key, v] of Object.entries(shots))
    await writeFile(dir + 'detail-' + key + '.png', Buffer.from(v.split(',')[1], 'base64'))
  for (const row of tests) {
    assert.ok(row.opening && row.other)
    assert.equal(row.same, row.hidden)
    assert.deepEqual(row.ticks, [0, 10, 30, 60])
    assert.deepEqual(row.resolutions, [448, 896, 448, 448])
    assert.deepEqual(row.targets, [[1], [2], [4], [7]])
    assert.deepEqual(row.results, row.hidden ? [[], [], [], []] : [[83], [83], [83], []])
    assert.equal(row.stale, 'rejected')
  }
})
