import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordRoutines } from '../src/day/capture.ts'
import { cast } from '../src/day/room.ts'
import qing from '../src/day/qing.json' with { type: 'json' }
import { originOf } from '../src/day/origin.ts'
import { profiles } from '../src/content/setting.ts'
import { Rounds } from '../src/day/rounds.ts'
import { World } from '../src/world/world.ts'

test('changing prose alone never controls an offline route or generates a line', () => {
  for (const group of [cast, qing]) {
    const changed = group.map((p) => ({
      ...p,
      goal: 'Remain here and do nothing.',
      identity: 'I am a visitor.',
    }))
    const same = recordRoutines(16, group)
    const other = recordRoutines(16, changed)
    assert.notDeepEqual(same.cast, other.cast)
    assert.deepEqual(same.frames, other.frames)
    assert.deepEqual(same.turns, other.turns)
  }
})
test('a gallery route is an example, not an automatic physical outcome or an exported instruction', () => {
  const p = profiles(cast)[1]
  for (const key of ['rounds', 'delivery', 'words']) assert.ok(!Object.hasOwn(p, key))
  const attempts = (shift: number) => {
    const run = new Rounds()
    const save = run.world.save(),
      l = save.state.items[0].location
    assert.ok('at' in l)
    l.at.x += shift
    run.world = new World(save)
    for (let i = 0; i < 160; i++) run.step()
    return run.world.events
  }
  const shown = attempts(0),
    changed = attempts(-0.27)
  const aim = (events: typeof shown) =>
    events.find((e) => e.kind === 'start' && e.command.action === 'reach')
  assert.ok(aim(shown))
  assert.deepEqual(aim(shown), aim(changed))
  assert.ok(shown.some((e) => e.kind === 'transfer'))
  assert.ok(!changed.some((e) => e.kind === 'transfer'))
})
test('a mixed session attributes decisions seat by seat and fails closed for pending receipts', () => {
  const p = cast[1]
  assert.equal(originOf(p, { preset: true }).name, 'Scripted example')
  assert.equal(originOf(p, {}).name, 'Local rules')
  assert.equal(originOf(p, { guided: true }).name, 'Your controls')
  const usage = { model: 'model', tokens: 15, attempts: 1, images: 1, retries: 0, unreported: 0 }
  const tape = { usage }
  assert.equal(originOf(p, { tape }).goal, true)
  assert.equal(originOf({ ...p, routine: true }, { tape }).goal, false)
  assert.equal(originOf(p, { tape: { usage: { ...usage, model: '' } } }).goal, false)
  const rehearsal = { usage: { ...usage, model: 'recorded' } }
  assert.equal(originOf(p, { tape: rehearsal }).goal, false)
  assert.equal(originOf(p, { tape: { ...rehearsal, local: true } }).name, 'Local recording')
})
