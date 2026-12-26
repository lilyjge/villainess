import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { openShared } from '../src/agent/shared.ts'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { loadArchive } from '../src/review.ts'

const silent = { action: null, speech: null, reconsiderAfterSeconds: null }
const reach = {
  ...silent,
  action: {
    action: 'reach' as const,
    frame: 1,
    uv: [0.5, 0.5] as [number, number],
    hand: 'right' as const,
  },
}

function fixture({
  turns = [1, 1],
  decisionTicks = 400,
  phase = 0,
  openingOnly = false,
  item = stone,
  offset = 0,
} = {}) {
  const setup = desktop(item)
  const profiles = new Map(
    setup.people.map((p, i) => [
      p.id,
      {
        context: { goal: i ? 'Read.' : 'Carry.', places: [], memories: [] },
        visualPhase: i ? phase : 0,
      },
    ]),
  )
  const projections = new Projections()
  const camera = new PerspectiveCamera()
  camera.projectionMatrixInverse.identity()
  const trial = openShared(
    {
      projections,
      arrange: () => projections.clear(),
      read(s, p, n) {
        const second = p.id === setup.people[1].id
        camera.matrixWorld.makeTranslation(second ? offset : 0, 1.06 + item.height, 0)
        projections.record(p.id, n, s.tick, camera, 1, 1, new Uint8Array([128, 0, 0, 0]))
        return {
          width: 1,
          height: 1,
          luma: [10],
          png: 'data:image/png;base64,' + (second ? 'AQ==' : 'AA=='),
        }
      },
    },
    { title: 'Desk', setup, profiles },
    { turns, decisionTicks, openingOnly },
  )
  const start = trial.advance(0)
  const [a, b] = start.arrivals
  return { trial, start, a, b, projections }
}

test('archiving only the opening keeps later private aims valid across a long delay', () => {
  for (const openingOnly of [false, true]) {
    const { trial, a, b } = fixture({ openingOnly })
    trial.finishTurn(b, silent)
    assert.equal(trial.observe(a), 10)
    const [view] = trial.advance(40).arrivals
    const frame = view.packet.targets.at(-1)!.frame
    assert.ok(frame > 1)
    trial.advance(230)
    assert.equal(
      trial.finishTurn(view, { ...reach, action: { ...reach.action, frame } }).result.motion,
      'issued',
    )
    assert.ok(trial.advance(600).done)
    const { archive } = trial.finish()
    assert.equal(archive.effects.filter((e) => e.kind === 'transfer').length, 1)
    if (openingOnly) assert.ok(archive.moments.slice(1).every((m) => !m.witnesses.length))
  }
})

test('opening packets stay local even with identical serials, frames and arrival ticks', () => {
  const { trial, start, a, b } = fixture({ offset: 0.15 })
  assert.equal(start.tick, 0)
  assert.equal(a.serial, b.serial)
  assert.notEqual(a.decision, b.decision)
  assert.deepEqual(a.packet.targets, b.packet.targets)
  assert.notEqual(a.packet.images[0].png, b.packet.images[0].png)
  assert.deepEqual(
    start.arrivals.map((r) => r.packet.personal.goal),
    ['Carry.', 'Read.'],
  )
  for (const arrival of start.arrivals) {
    for (const key of ['seat', 'serial', 'decision', 'actor']) assert(!(key in arrival.packet))
    assert.deepEqual(
      start.samples[arrival.seat].filter((s) => s.sense === 'sight').map((s) => s.tick),
      [0],
    )
  }
  assert.throws(() => trial.finishTurn({ ...a, seat: 1 }, reach), /matching/)
  assert.throws(() => trial.observe({ ...b, decision: a.decision }), /matching/)
  assert.throws(() => trial.finish(), /Unfinished/)
  trial.advance(190)
  assert.throws(() => trial.advance(189), /absolute/)
  trial.finishTurn(b, reach)
  assert.throws(() => trial.finishTurn(b, silent), /matching/)
  trial.finishTurn(a, reach)
  assert(trial.advance(500).done)
  const { archive } = trial.finish()
  assert.deepEqual(
    archive.effects.filter((e) => e.kind === 'start').map((e) => e.command.at.x),
    [0, 0.15],
  )
  assert.deepEqual(
    archive.effects.filter((e) => e.kind === 'transfer').map((e) => e.tick),
    [263],
  )
})

test('a fresh look waits for its own phase, leaving the other actor free to speak and wake', () => {
  const { trial, a, b } = fixture({ phase: 4, turns: [1, 2] })
  trial.advance(1)
  assert.equal(trial.observe(a), 10)
  assert.throws(() => trial.observe(a), /matching/)
  assert.throws(() => trial.finishTurn(a, null), /matching/)
  trial.advance(2)
  trial.finishTurn(b, {
    ...silent,
    speech: { volume: 'normal', text: 'Wait here.' },
    reconsiderAfterSeconds: 0.025,
  })
  const first = trial.advance(80)
  assert.equal(first.tick, 4)
  const [next] = first.arrivals
  assert.equal(next.seat, 1)
  assert.equal(next.serial, 2)
  assert.deepEqual(next.packet.triggers, ['reminder'])
  assert.equal(trial.observe(next), 14)
  const fresh = trial.advance(80)
  assert.equal(fresh.tick, 10)
  const [view] = fresh.arrivals
  assert.equal(view.kind, 'view')
  assert.equal(view.decision, a.decision)
  assert.equal(view.packet.sensations[0].words, 'Wait here.')
  assert.equal(view.packet.sensations[0].tick, 2)
  assert.equal(trial.finishTurn(view, reach).result.motion, 'rejected')
  const other = trial.advance(80)
  assert.equal(other.tick, 14)
  assert.equal(other.arrivals[0].decision, next.decision)
  assert(!other.arrivals[0].packet.sensations.some((c) => c.words))
  trial.finishTurn(next, null)
  assert(trial.advance(80).done)
  const tape = loadArchive(JSON.stringify(trial.finish().archive))
  assert.deepEqual(
    tape.signals.filter((s) => s.observed.words).map((s) => s.seat),
    [0],
  )
  assert.deepEqual(
    tape.effects.map((e) => e.kind),
    ['voice'],
  )
})

test('an earlier voice preserves both private reminders and the other listener’s phase', () => {
  const { trial, a, b } = fixture({ turns: [4, 2], phase: 4 })
  trial.finishTurn(a, { ...silent, reconsiderAfterSeconds: 1 })
  assert.equal(trial.advance(15).tick, 15)
  trial.finishTurn(b, {
    ...silent,
    speech: { volume: 'normal', text: 'Hello.' },
    reconsiderAfterSeconds: 1,
  })
  const interrupted = trial.advance(150)
  assert.equal(interrupted.tick, 20)
  const [early] = interrupted.arrivals
  assert.equal(early.seat, 0)
  assert(early.packet.triggers.includes('voice'))
  assert.equal(early.packet.sensations.filter((s) => s.words === 'Hello.').length, 1)
  trial.finishTurn(early, { ...silent, reconsiderAfterSeconds: 1.5 })

  // The second reminder (110) does not replace the original one (60).
  // The other speaker's 75-tick deadline falls on their tick 84 exposure.
  for (const [tick, seat] of [
    [60, 0],
    [84, 1],
    [110, 0],
  ]) {
    const state = trial.advance(150)
    assert.equal(state.tick, tick)
    assert.equal(state.arrivals.length, 1)
    const [next] = state.arrivals
    assert.equal(next.seat, seat)
    assert.deepEqual(next.packet.triggers, ['reminder'])
    assert(!next.packet.sensations.some((s) => s.words))
    trial.finishTurn(next, silent)
  }
  assert(trial.advance(150).done)
  assert.equal(trial.finish().archive.signals.filter((s) => s.observed.words).length, 1)
})

for (const item of [paper, stone])
  test(`concurrent attempts on ${item.label} retain one owner regardless of reply order or pulse size`, () => {
    function run(chunk: number, reverse: boolean) {
      const { trial, a, b } = fixture({ item })
      for (let t = chunk; t < 60; t += chunk) assert.equal(trial.advance(t).tick, t)
      assert.equal(trial.advance(60).tick, 60)
      for (const route of reverse ? [b, a] : [a, b]) trial.finishTurn(route, reach)
      for (let t = 60 + chunk; !trial.advance(t).done; t += chunk) assert(t < 300)
      const { archive, counts } = trial.finish()
      const transfers = archive.effects.filter((e) => e.kind === 'transfer')
      assert.deepEqual(
        transfers.map((e) => e.tick),
        [133],
      )
      assert.deepEqual(transfers[0].to, { owner: 'reader', hand: 'right' })
      assert.deepEqual(archive.moments.at(-1)!.state.items[0].location, transfers[0].to)
      assert.deepEqual(
        counts.actors.map((s) => s.attention.pendingViews),
        [6, 6],
      )
      return archive
    }
    assert.deepEqual(run(1, false), run(200, true))
  })

test('the window bounds new turns while speech, contact and a late observation finish', () => {
  const { trial, a, b, projections } = fixture({ turns: [3, 3], decisionTicks: 25 })
  trial.finishTurn(a, { ...reach, reconsiderAfterSeconds: 0.1 })
  const {
    arrivals: [again],
  } = trial.advance(200)
  assert.equal(again.packet.tick, 10)
  trial.finishTurn(again, { ...silent, reconsiderAfterSeconds: 0.25 })
  assert.equal(trial.advance(200).tick, 200)
  assert(projections.at('neighbour', 1, [0.5, 0.5]))
  assert.equal(projections.at('reader', 1, [0.5, 0.5]), null)
  trial.observe(b)
  const late = trial.advance(300)
  assert.equal(late.tick, 210)
  trial.finishTurn(b, { ...silent, speech: { volume: 'normal', text: 'Thank you.' } })
  const end = trial.advance(300)
  assert(end.done)
  assert(end.samples[0].some((s) => s.sense === 'hearing' && s.words === 'Thank you.'))
  const { archive, counts } = trial.finish()
  assert.equal(archive.effects.filter((e) => e.kind === 'transfer').length, 1)
  assert.deepEqual(
    counts.actors.map((s) => s.reasoning.requests),
    [2, 1],
  )
})
