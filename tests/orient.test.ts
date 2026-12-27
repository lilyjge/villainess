import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import type { Body } from '../src/world/types.ts'

function room(socialGaze: boolean | 'motion' = true) {
  const world = new World({
    people: [
      { id: 'one', x: 0, z: 0, yaw: 0 },
      { id: 'two', x: 0.56, z: 1.72, yaw: Math.PI },
    ],
    floor: { left: -4, right: 4, near: 4, far: -4 },
    tables: [],
    cases: [],
    items: [],
    panels: [],
    responsive: true,
    socialGaze,
    pacedSpeech: true,
  })
  world.say('two', { text: 'Hi.', volume: 'normal' })
  world.advance(40)
  return world
}

test('a glance targets the visible patch and cannot follow a source behind it', () => {
  const previous = room(false)
  assert.equal(previous.body('one').glance, undefined)
  const w = room()
  const a = w.body('one')
  assert.deepEqual(a.glance?.sector, { side: 0, heading: 0 })
  assert.equal(a.gaze.yaw, 0)
  a.glance!.patch = { x: 0.48, y: 1.56, z: 1.63 }
  const copy = new World(w.save())
  // Only the other person's position differs after the sighting.
  copy.body('two').x = -1
  for (let t = 0; t < 150; t++) {
    w.step()
    copy.step()
    assert.deepEqual(copy.body('one').gaze, a.gaze)
    if (t === 35) assert.ok(a.gaze.yaw > 0.25)
  }
  assert.equal(a.glance, undefined)
  assert.equal(a.gaze.yaw, 0)
})

test('keep a centred gaze stable and reject a future auditory cue', () => {
  const w = room('motion')
  const a = w.body('one')
  const old = { ...a.gaze }
  a.glance!.patch = { x: 0.017, y: 1.573, z: 1.19 }
  const copy = w.save()
  copy.state.people[0].glance!.sector!.heard = w.state.tick + 1
  assert.throws(() => new World(copy), /glance/)
  for (let t = 0; t < 115; t++) {
    w.step()
    assert.deepEqual(a.gaze, old)
  }
})

test('reject corrupt glances when resuming a saved world', () => {
  const world = room()
  for (const alter of [
    (g: NonNullable<Body['glance']>) => {
      g.start = Infinity
    },
    (g: NonNullable<Body['glance']>) => {
      g.sector!.heading = NaN
    },
    (g: NonNullable<Body['glance']>) => {
      g.patch = { x: 0, y: NaN, z: 0 }
    },
  ]) {
    const copy = world.save()
    alter(copy.state.people[0].glance!)
    assert.throws(() => new World(copy), /glance/)
  }
})
