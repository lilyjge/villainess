import test from 'node:test'
import assert from 'node:assert/strict'
import { angle, distance } from '../src/core/plan.ts'
import { Replay } from '../src/day/tape.ts'
import { Practice } from '../src/day/practice.ts'
import { Rounds } from '../src/day/rounds.ts'
import { direction } from '../src/day/steering.ts'
import layout from './fixtures/workroom.json' with { type: 'json' }
import people from './fixtures/workers.json' with { type: 'json' }

function start() {
  const room = structuredClone(layout)
  room.room.tables = []
  room.room.items = []
  room.stations[0].z = -11
  const cast = people.slice(0, 1)
  const rounds = new Rounds(cast, 109, room)
  const practice = new Practice(rounds)
  practice.guide(0)
  const p = rounds.world.body('a')
  const advance = (n: number) => {
    for (let i = 0; i < n; i++) practice.step()
  }
  const keys = (keys: string, on: boolean) => {
    for (const k of keys) {
      assert.ok(direction(k))
      practice.key(k, on)
    }
  }
  const save = () => JSON.parse(JSON.stringify(practice.log.export(cast, room)))
  return { rounds, practice, p, advance, keys, save }
}

test('tap to take a measured step or turn, hold to walk without keyboard repeat', () => {
  const { p, advance, keys, save } = start()
  keys('w', true)
  keys('w', false)
  advance(65)
  assert.ok(Math.abs(p.z + 11.48) < 1e-8)
  keys('q', true)
  advance(4)
  keys('q', false)
  advance(40)
  assert.ok(Math.abs(angle(p.yaw - Math.PI) - Math.PI / 6) < 1e-8)
  keys('e', true)
  keys('e', false)
  advance(40)
  keys('w', true)
  advance(65)
  keys('w', true)
  advance(55)
  keys('w', false)
  const z = p.z
  assert.ok(z < -13.26 && z > -13.28)
  advance(24)
  const stopped = p.z
  assert.ok(z - stopped > 0.15 && z - stopped < 0.16)
  advance(46)
  assert.equal(p.z, stopped)
  assert.ok(save().frames.length < 18)
})

test('hold a direction across the initial pivot and combine keys without turning in circles', () => {
  const { p, advance, keys } = start()
  keys('sa', true)
  advance(140)
  assert.ok(p.x < 12 && p.z > -10)
  assert.ok(Math.abs(angle(p.yaw + Math.PI / 4)) < 1e-8)
  keys('a', false)
  // Allow the first lateral step to finish before checking the corrected heading.
  advance(48)
  keys('s', false)
  // Momentum carries a small lateral component through a change of course.
  assert.ok(Math.abs(p.yaw) < 0.02)
  assert.ok(p.z > -9.45)
})

test('a curve, concurrent look, release and focus loss survive replay at every tick', () => {
  const { rounds, p, practice, advance, keys, save } = start()
  const trace = []
  const sample = () => [p.x, p.z, p.yaw, p.gaze.pitch, p.gaze.yaw, p.motion, p.stride]
  for (let i = 0; i < 280; i++) {
    if (i === 0) keys('w', true)
    if (i === 48) keys('q', true)
    if (i === 99) keys('q', false)
    if (i === 111) assert.ok(practice.use({ action: 'look', yaw: -0.2, pitch: 0.43 }))
    if (i === 137) assert.ok(p.fixation)
    if (i === 149) practice.dropKeys()
    if (i === 166) keys('w', false)
    trace.push(sample())
    advance(1)
  }
  const tape = save()
  const replay = new Replay(tape)
  assert.ok(tape.frames.length < 20)
  for (let i = trace.length - 1; i >= 0; i--) {
    const a = replay.at(i).people[0]
    assert.deepEqual([a.x, a.z, a.yaw, a.gaze.pitch, a.gaze.yaw, a.motion, a.stride], trace[i])
  }
  assert.ok(distance(p, { x: trace[0][0], z: trace[0][1] }) > 1.5)
  const braking = distance(p, { x: trace[149][0], z: trace[149][1] })
  assert.ok(braking > 0.15 && braking < 0.16)
  assert.equal(trace[169][0], p.x)
  assert.equal(trace[169][1], p.z)
  assert.ok(!rounds.world.events.some((e) => e.kind === 'fail'))
})

test('pressing into a wall stops there, without revealing a detour or retrying forever', () => {
  const { p, rounds, advance, keys } = start()
  keys('a', true)
  advance(350)
  assert.ok(p.x > 11.37 && p.x < 11.4)
  assert.equal(rounds.world.events.filter((e) => e.kind === 'fail').length, 1)
  assert.equal(p.active, null)
  assert.deepEqual(p.queue, [])
  keys('a', false)
  keys('s', true)
  // A half turn also has to accelerate from rest.
  advance(94)
  keys('s', false)
  assert.ok(p.x > 11.95)
})

test('hold a sidestep, turn the eyes, back up and let go without changing the body heading', () => {
  const { p, practice, advance, save } = start()
  const trace = []
  const sample = (p: (typeof practice.run.world.state.people)[number]) =>
    structuredClone([p.x, p.z, p.yaw, p.velocity, p.gaze, p.feet])
  for (let i = 0; i < 276; i++) {
    if (!i) practice.key('a', true, true)
    if (i === 42) assert.ok(practice.use({ action: 'look', yaw: 0.19, pitch: 0.1 }))
    if (i === 93) practice.key('s', true)
    if (i === 127) practice.key('a', false)
    if (i === 198) practice.key('s', false)
    trace.push(sample(p))
    advance(1)
    assert.equal(p.yaw, Math.PI)
  }
  assert.ok(p.x < 12.1 && p.z > -10.15)
  assert.deepEqual(p.velocity, { x: 0, z: 0 })
  const replay = new Replay(save())
  for (let i = trace.length - 1; i >= 0; i--)
    assert.deepEqual(sample(replay.at(i).people[0]), trace[i])
})

test('explicit stop, a new task or handing back control retires the held walk', () => {
  for (const action of ['stop', 'bow', 'release']) {
    const { p, practice, advance, keys } = start()
    keys('w', true)
    advance(28)
    if (action === 'release') practice.guide()
    else practice.use({ action: action === 'stop' ? 'stop' : 'bow' })
    const at = p.z
    keys('w', false)
    advance(16)
    if (action === 'release') assert.equal(practice.seat, undefined)
    else {
      assert.ok(at - p.z > 0.07 && at - p.z < 0.09)
      const stopped = p.z
      advance(12)
      assert.equal(stopped, p.z)
      assert.equal(p.active?.command.action, action === 'bow' ? 'bow' : undefined)
    }
  }
})
