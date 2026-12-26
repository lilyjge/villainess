import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Rounds } from '../src/day/rounds.ts'
import { recordRoutines } from '../src/day/capture.ts'
import { Replay } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'
import layout from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

test('a local camera pass can revisit each command and contact from either direction', () => {
  const tape = recordRoutines(20)
  const replay = new Replay(tape)
  const run = new Rounds()
  const landmarks = [0, 91, 92, 93, 283, 442, 684, 685, 686, 753, 855, 1018, 1199, 1200]
  const states = new Map()
  for (let t = 0; t <= replay.end; t++) {
    const s = run.world.state
    assert.deepEqual(replay.at(t), s)
    if (landmarks.includes(t)) states.set(t, structuredClone(s))
    run.step()
  }
  for (const t of landmarks.reverse()) assert.deepEqual(replay.at(t), states.get(t))
  assert.ok(tape.frames.length < 120)
  assert.equal(tape.usage.attempts, 0)
  assert.deepEqual(
    entries(tape)
      .filter((e) => e.kind === 'contact')
      .map((e) => e.tick),
    [92, 685],
  )
  assert.ok(tape.turns.length >= 1)
  assert.ok(tape.turns.every((t) => !t.thought && !t.image && t.speech))
})
test('the same recording path works without court landmarks or routines', () => {
  const tape = recordRoutines(5, workers, 454, layout)
  const replay = new Replay(tape)
  assert.equal(replay.at(275).people.length, 2)
  assert.deepEqual(replay.at(241).floor, layout.room.floor)
  assert.equal(tape.turns.length, 0)
  assert.throws(() => recordRoutines(0))
})
