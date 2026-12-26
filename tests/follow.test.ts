import { test } from 'node:test'
import assert from 'node:assert/strict'
import { populate } from '../src/content/setting.ts'
import { World } from '../src/world/world.ts'
import { guidedStep } from '../src/world/follow.ts'
import layout from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

function trial(panel = false) {
  const setup = populate(layout, workers.slice(0, 1)).setup
  setup.tables = []
  setup.items = []
  setup.panels = panel ? [{ x: 13, z: -10, y: 0, width: 3, height: 1, depth: 0.08, loss: 10 }] : []
  setup.passing = 'yield'
  setup.balanced = true
  setup.planted = true
  const w = new World(setup)
  const p = w.state.people[0]
  const target = { x: 13, y: 1.45, z: -13 }
  const step = { action: 'walk' as const, to: { x: 13, z: -13 }, trail: [], follow: 1.2 }
  const see = (z = target.z, vz = 0, walking = true) =>
    w.fixate(p.id, { ...target, z }, 10, { x: 0, y: 0, z: vz }, walking)
  return { w, p, see, step }
}

test('renewals are short, retain one activity and expire without another sight', () => {
  const { w, p, step, see } = trial()
  assert.ok(w.enqueue(p.id, step))
  for (let t = 0; t < 120; t += 10) {
    assert.ok(see())
    w.advance(10)
    assert.equal(p.active?.start, 0)
  }
  const at = p.z
  assert.ok(at < -11.1)
  assert.equal(w.events.filter((e) => e.kind === 'start').length, 1)
  const copy = new World(w.save())
  w.advance(50)
  copy.advance(50)
  assert.deepEqual(copy.state, w.state)
  assert.equal(p.z, at)
  assert.equal(p.active, null)
  assert.equal(p.fixation, undefined)
  assert.notEqual(p.last, 'arrive')
})

test('an unrelated gaze, a wrong gap or a missed exposure cannot renew the feet', () => {
  const { w, p, step, see } = trial()
  for (const follow of [0, 0.84, NaN, 3.01])
    assert.equal(w.enqueue(p.id, { ...step, follow }), false)
  assert.equal(w.enqueue(p.id, { ...step, trail: undefined }), false)
  assert.ok(w.enqueue(p.id, step))
  assert.ok(see())
  w.advance(7)
  const stopped = p.z
  assert.ok(see(-12, 0, false))
  w.advance(6)
  assert.equal(p.active, null)
  assert.equal(p.z, stopped)
  assert.ok(p.fixation?.motion)
  assert.equal(guidedStep(p, 11, 1.2), undefined)
})

test('closing speed depends on relative motion and the feet can wait without a backward step', () => {
  const { p, see, w, step } = trial()
  const speeds = [-0.011, 0, 0.011].map((velocity) => {
    assert.ok(see(p.z - 1.34, velocity))
    return guidedStep(p, 1, 1.2)!.pace
  })
  assert.ok(speeds[0] > speeds[1] && speeds[1] > speeds[2])
  assert.ok(w.enqueue(p.id, step))
  const initial = p.z
  see(initial - 0.81)
  w.advance(10)
  assert.equal(p.z, initial)
  see(initial - 1.7)
  w.advance(10)
  assert.ok(p.z < initial)
  const invalid = w.save()
  const command = invalid.state.people[0].active!.command
  if (command.action === 'walk') command.follow = 0
  assert.throws(() => new World(invalid), /following/)
})
test('alignment requires a valid sight-guided walk and survives a save only with it', () => {
  const { w, p, see, step } = trial()
  const pair = { ...step, alongside: true as const }
  assert.equal(w.enqueue(p.id, { ...pair, follow: undefined }), false)
  assert.ok(w.enqueue(p.id, pair))
  const pending = w.save()
  const next = pending.state.people[0].queue[0]
  if ('follow' in next) delete next.follow
  assert.throws(() => new World(pending), /following/)
  assert.ok(see(p.z - 1.6, -0.015))
  w.advance(4)
  p.active!.alignment = { yaw: Math.PI, side: -1, pace: 1.05, room: 5 }
  const copy = new World(w.save())
  w.advance(5)
  copy.advance(5)
  assert.deepEqual(copy.state, w.state)
  for (const bad of [
    { yaw: NaN },
    { pace: 3 },
    { pace: -1 },
    { side: 0 },
    { room: -5 },
    { room: 2.5 },
  ]) {
    const saved = w.save()
    Object.assign(saved.state.people[0].active!.alignment!, bad)
    assert.throws(() => new World(saved), /alignment/)
  }
  const cmd = p.active!.command
  if (cmd.action === 'walk') {
    delete cmd.follow
    assert.throws(() => new World(w.save()), /following/)
    delete cmd.alongside
    assert.throws(() => new World(w.save()), /alignment/)
  }
})

test('a visible point past a low barrier cannot pull a walker through it', () => {
  const { w, p, step, see } = trial(true)
  w.enqueue(p.id, step)
  for (let t = 0; t < 100; t += 10) {
    see()
    w.advance(10)
    if (!p.active) break
  }
  assert.ok(p.z > -9.7)
  assert.equal(p.active, null)
  assert.ok(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
})
