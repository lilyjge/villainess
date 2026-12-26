import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { validAim } from '../src/world/eye-head.ts'
import { populate } from '../src/content/setting.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import workers from './fixtures/workers.json' with { type: 'json' }

function trial(eyeHead = true) {
  const setup = populate(room, workers).setup
  setup.people[0].gaze = { yaw: 0, pitch: 0 }
  setup.eyeHead = eyeHead
  return new World(setup)
}
test('eyes take up the first part of a rapid look as the head gathers speed', () => {
  for (const sign of [1, -1]) {
    const w = trial(),
      p = w.state.people[0]
    w.fixate(p.id, { yaw: sign * 1.12, pitch: -0.39 }, 120)
    w.advance(3)
    assert.ok(Math.abs(p.neck!.yaw) < Math.abs(p.gaze.yaw) * 0.4)
    let peak = 0
    for (let t = 0; t < 100; t++) {
      w.step()
      assert.ok(validAim(p))
      assert.ok(sign * p.neck!.yaw <= sign * p.gaze.yaw)
      peak = Math.max(peak, Math.abs(p.gaze.yaw - p.neck!.yaw))
    }
    assert.ok(peak > 0.34)
    assert.ok(Math.abs(p.neck!.yaw) > 0.87 && Math.abs(p.neck!.yaw) < 0.93)
    assert.ok(Math.abs(p.gaze.pitch - p.neck!.pitch) < 0.1)
  }
})
test('a change of target and a save mid-sweep preserve neck motion on the world clock', () => {
  const w = trial(),
    p = w.state.people[0]
  w.fixate(p.id, { yaw: -1.22, pitch: 1.35 }, 120)
  w.advance(11)
  const copy = new World(JSON.parse(JSON.stringify(w.save())))
  for (const target of [
    { yaw: 1.21, pitch: -0.82 },
    { yaw: 0, pitch: 0.03 },
  ]) {
    for (const world of [w, copy]) world.fixate(p.id, target, 64)
    for (let t = 0; t < 68; t++) {
      w.step()
      copy.step()
      assert.ok(validAim(p))
      assert.deepEqual(copy.state.people[0], p)
    }
  }
  const invalid = w.save()
  invalid.state.people[0].neck!.pitch = 0.9
  assert.throws(() => new World(invalid), /head aim/)
  assert.equal(trial(false).state.people[0].neck, undefined)
})
test('the same gaze instruction has the same sight line and action timing', () => {
  const a = trial(),
    b = trial(false)
  for (const w of [a, b]) {
    const p = w.state.people[0]
    w.enqueue(
      p.id,
      { action: 'look', gaze: { yaw: -0.95, pitch: 0.6 } },
      { action: 'turn', yaw: 0.68 },
      { action: 'bow', lowerEyes: true },
    )
  }
  for (let t = 0; t < 370; t++) {
    a.step()
    b.step()
    assert.deepEqual(a.state.people[0].gaze, b.state.people[0].gaze)
  }
  assert.deepEqual(a.events, b.events)
})
