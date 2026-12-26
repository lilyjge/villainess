// One recorded private read. Compare actual movement, the refresh and the
// next decision without ever using the archive to construct an input.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  // A study deadline bounds new decisions, never a pending command or contact.
  const timed = await page.evaluate(async () => {
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const trial = openContinuous(
      eyes,
      { task: 'stroll' },
      {
        policy: 'deliberate',
        images: 60,
        decisionTicks: 75,
      },
    )
    let state = trial.current()
    const openings = []
    while (state.dispatch) {
      const { serial, packet } = state.dispatch
      openings.push(packet.tick)
      trial.advance(serial, 1)
      state = trial.finishTurn(
        serial,
        { action: null, speech: null, reconsiderAfterSeconds: 0.05 },
        false,
      )
    }
    return { openings, end: trial.archive().moments.at(-1).state.tick }
  })
  assert.deepEqual(timed.openings, [10, 20, 30, 40, 50, 60, 70, 80])
  assert(timed.end >= 114)

  const results = await page.evaluate(async () => {
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const { loadArchive } = await import('/src/review.ts')
    const results = []
    for (const [stop, elapsed] of [
      [false, 50],
      [true, 50],
      [true, 200],
    ]) {
      const trial = openContinuous(eyes, { task: 'stroll' }, { policy: 'deliberate', images: 12 })
      const first = trial.current()
      const { serial, packet } = first.dispatch
      const remembered = first.samples.find((x) => x.sense === 'sight' && x.tick === 0)
      trial.advance(serial, 25)
      const fresh = trial.refresh(serial)
      trial.advance(serial, elapsed)
      const answer = {
        speech: null,
        action: stop ? { action: 'stop', activity: first.activity } : null,
        reconsiderAfterSeconds: null,
      }
      const next = trial.finishTurn(serial, answer, false)
      trial.finishTurn(next.dispatch.serial, null, true)
      const tape = loadArchive(JSON.stringify(trial.archive()))
      const effects = tape.effects.filter((e) => e.actor === tape.moments[0].state.people[0].id)
      const moves = effects.filter((e) => e.kind === 'move')
      const input = (p) => ({
        tick: p.tick,
        targets: p.targets,
        words: p.sensations.filter((s) => s.words),
        activity: p.self.activity,
      })
      results.push({
        unseen:
          remembered.png !== packet.images[0].png &&
          !packet.targets.some((t) => t.frame === remembered.frame),
        opening: input(packet),
        refresh: input(fresh.packet),
        next: input(next.dispatch.packet),
        samples: [...first.samples, ...fresh.samples, ...next.samples].filter((s) => s.words),
        status: next.result.motion,
        resolved: next.resolved,
        pauses: effects.filter((e) => e.kind === 'pause').length,
        lastMove: moves.at(-1).tick,
        distance: moves[0].to.z - moves.at(-1).to.z,
      })
    }
    return results
  })
  for (const r of results) {
    assert(r.unseen)
    assert.equal(r.opening.activity, 'walk')
    assert.equal(r.refresh.activity, 'walk')
    assert.deepEqual(
      r.refresh.targets.map((t) => t.frame),
      [5],
    )
    assert.deepEqual(
      r.refresh.words.map((w) => w.tick),
      [25],
    )
    assert.deepEqual(r.refresh.words, r.next.words)
    assert.deepEqual(r.refresh.words, r.samples)
    assert.equal(r.pauses, 0)
  }
  const [continued, stopped, late] = results
  assert.deepEqual(
    results.map((r) => r.status),
    ['none', 'issued', 'obsolete'],
  )
  assert.equal(stopped.lastMove, stopped.resolved)
  assert(continued.lastMove > continued.resolved)
  assert(late.lastMove < late.resolved)
  assert.equal(continued.distance, late.distance)
  assert(stopped.distance < continued.distance)
  console.table(
    results.map(({ status, resolved, lastMove, distance }) => ({
      status,
      resolved,
      lastMove,
      distance,
    })),
  )
})
