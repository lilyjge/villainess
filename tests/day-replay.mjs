import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { inclination } from '../src/world/head.ts'
import { faceAt } from '../src/world/expression.ts'
import { World } from '../src/world/world.ts'
import { Replay } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'
const json = async (path) => JSON.parse(await readFile(path, 'utf8'))
for (const dir of process.argv.slice(2)) {
  const tape = await json(dir + '/day.json')
  const { moments, effects } = await json(dir + '/archives/day.json')
  const replay = new Replay(tape)
  // A reply at the same tick can change the command queue after exposure.
  // Its start and all physical transfers occur on a subsequent world step.
  // Node and Chromium can round trigonometry differently by an ulp.
  // Compare all continuous pose channels to the same metric tolerance.
  // Topology, discrete state, events and physical ownership stay exact.
  let error = 0
  function pose(actual, expected, field) {
    if (typeof expected === 'number') {
      assert.equal(typeof actual, 'number')
      // The two signed endpoints of atan2 represent the same orientation.
      // Keep every other raw difference, including out-of-range values.
      const endpoint =
        field === 'yaw' && Math.abs(actual) === Math.PI && Math.abs(expected) === Math.PI
      error = Math.max(error, endpoint ? 0 : Math.abs(actual - expected))
    } else if (expected && typeof expected === 'object') {
      assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort())
      for (const name of Object.keys(expected)) pose(actual[name], expected[name], name)
    } else assert.deepEqual(actual, expected)
  }
  for (const { state } of moments) {
    const actual = replay.at(state.tick)
    assert.deepEqual(actual.items, state.items)
    assert.deepEqual(actual.cases, state.cases)
    assert.deepEqual(actual.panels, state.panels)
    for (const [i, p] of state.people.entries()) {
      const other = actual.people[i]
      for (const key of ['x', 'z', 'yaw', 'motion', 'stride']) pose(other[key], p[key], key)
      pose(other.gaze, p.gaze)
      // A fresh exposure can start an eye movement at this very boundary.
      if (p.glance?.indicated !== undefined && p.glance.start < state.tick)
        pose(other.glance, p.glance)
      const offset = (who) =>
        who.head && inclination(who.head, actual.tick, who.gaze.pitch, who.gaze.yaw)
      if (other.head?.start !== actual.tick) pose(offset(other), offset(p))
      pose(other.feet, p.feet)
      pose(other.work, p.work)
      pose(other.steady, p.steady)
      pose(other.carriage, p.carriage)
      assert.deepEqual(other.support, p.support)
      assert.deepEqual(other.ear, p.ear)
      assert.equal(other.heardThrough, p.heardThrough)
      assert.deepEqual(faceAt(other.expression, actual.tick), faceAt(p.expression, state.tick))
    }
  }
  console.log('Maximum difference across JS runtimes', error)
  assert.ok(error < 1e-9)
  const contacts = effects.filter(
    (e) =>
      (e.kind === 'impact' && e.actor) ||
      e.kind === 'door' ||
      e.kind === 'transfer' ||
      ((e.kind === 'shift' || e.kind === 'mark') && e.first),
  )
  const list = entries(tape)
  const seat = (id) => tape.frames[0].people.findIndex((p) => p.id === id)
  assert.deepEqual(
    list.filter((e) => e.kind === 'contact').map((e) => [e.tick, e.seat]),
    contacts.map((e) => [e.tick, seat(e.actor)]),
  )
  assert.deepEqual(
    list.filter((e) => e.kind !== 'contact').map((e) => [e.tick, e.seat, e.words, e.kind]),
    effects
      .filter((e) => e.kind === 'voice')
      .map((e) => [e.tick, seat(e.actor), e.voice.text, e.voice.volume]),
  )
  const marks = effects.filter((e) => e.kind === 'mark')
  for (const e of marks) {
    const prior = tape.frames[0].items.find((item) => item.id === e.item).marks
    for (const tick of [e.tick, e.tick - 1, e.tick]) {
      const expected = marks.filter((m) => m.item === e.item && m.tick <= tick).map((m) => m.glyph)
      assert.deepEqual(replay.at(tick).items.find((i) => i.id === e.item).marks, [
        ...prior,
        ...expected,
      ])
    }
  }
  for (const e of [...contacts, ...contacts.slice().reverse()]) {
    if (e.kind === 'mark' || e.kind === 'door') continue
    if (e.kind === 'impact' || e.release) {
      // A release changes ownership at the socket, then moves during
      // the very same tick. Recompute that tick across a backwards read.
      const after = structuredClone(replay.at(e.tick).items)
      const tick = new World({ state: replay.at(e.tick - 1), events: [] })
      tick.step()
      assert(tick.events.some((x) => x.kind === e.kind && x.item === e.item && x.actor === e.actor))
      assert.deepEqual(tick.state.items, after)
      assert.deepEqual(replay.at(e.tick).items, after)
      continue
    }
    for (const [tick, expected] of [
      [e.tick, e.to],
      [e.tick - 1, e.from],
      [e.tick, e.to],
    ])
      assert.deepEqual(replay.at(tick).items.find((item) => item.id === e.item).location, expected)
  }
  console.log(dir, moments.length, 'poses and', contacts.length, 'contacts verified')
}
