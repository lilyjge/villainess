import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { Cadence } from '../src/agent/cadence.ts'
import { PassingLook } from '../src/agent/passing-look.ts'
import { notice } from '../src/world/acoustics.ts'
function walk() {
  const w = new World({
    floor: { left: -4, right: 4, near: 6, far: -2 },
    tables: [],
    panels: [],
    items: [],
    cases: [],
    responsive: true,
    socialGaze: 'motion',
    people: [{ x: 0, z: 0, id: 'a', yaw: 0 }],
  })
  w.enqueue('a', { action: 'walk', to: { x: 0, z: 5 } })
  w.advance(40)
  const p = w.body('a'),
    eyes = new PassingLook(109)
  const patch = { x: 1.08, y: 1.55, z: 3.5 }
  const sample = () => eyes.observe(p, w.state.tick, () => ({ ...patch }))
  assert.equal(sample(), false)
  w.advance(10)
  return { w, p, eyes, patch, sample }
}
test('a passing glance needs repeated visual evidence, releases on loss and survives a seek', () => {
  const { w, p, eyes, sample } = walk()
  assert.ok(sample())
  w.advance(10)
  assert.ok(p.gaze.yaw > 0.1)
  assert.ok(eyes.observe(p, w.state.tick, () => undefined))
  const clone = new World(w.save())
  w.advance(20)
  clone.advance(20)
  assert.deepEqual(clone.save(), w.save())
  assert.equal(p.glance, undefined)
  assert.equal(p.gaze.yaw, 0)
  assert.equal(sample(), false)
})
test('an abrupt change, receding movement or an old spot cannot trigger a glance', () => {
  for (const cue of ['farther', 'other side', 'stale', 'different height']) {
    const { patch, w, sample } = walk()
    if (cue === 'farther') patch.z += 0.3
    if (cue === 'other side') patch.x *= -1
    if (cue === 'stale') w.advance(30)
    if (cue === 'different height') patch.y -= 0.4
    assert.equal(sample(), false, cue)
  }
})
test('a new side voice can preempt a glance without supplying a source position', () => {
  const { p, w, sample } = walk()
  assert.ok(sample())
  w.advance(8)
  notice(
    w.state,
    p,
    {
      actor: 'far',
      tick: w.state.tick,
      kind: 'voice',
      voice: { volume: 'normal', text: 'Hello' },
      at: { x: -1.2, z: p.z, y: 1.56 },
    },
    15,
  )
  assert.equal(p.glance?.passing, undefined)
  assert.equal(p.glance?.patch, undefined)
  assert.equal(p.glance?.sector?.side, -1)
  assert.equal(p.glance?.from.yaw, 0)
  assert.doesNotThrow(() => new World(w.save()))
})
test('a sustained rhythm can turn the listener but a mixed beat, interruption or deliberate look takes priority', () => {
  for (const mode of ['steady', 'uneven', 'competing', 'speech', 'busy']) {
    const { w, p } = walk(),
      notice = new Cadence(0)
    const beats = mode === 'uneven' ? [0, 24, 57, 79, 103] : [0, 24, 48, 72, 96]
    for (let age = 0; age < 109; age++) {
      if (beats.includes(age))
        notice.hear({
          tick: w.state.tick,
          sense: 'hearing',
          sound: 'step',
          bearing: age === 48 && mode === 'competing' ? 'right' : 'left',
          strength: 'faint',
        })
      if (age === 100 && mode === 'speech')
        notice.hear({
          tick: w.state.tick,
          sense: 'hearing',
          sound: 'voice',
          bearing: 'right',
          strength: 'clear',
          words: 'Morning.',
        })
      if (age === 100 && mode === 'busy') w.fixate(p.id, { pitch: 0.1, yaw: 0 }, 40)
      assert.equal(notice.step(p, w.state.tick), age === 108 && mode === 'steady', mode)
      w.step()
    }
    if (mode !== 'steady') {
      assert.equal(p.glance, undefined)
      continue
    }
    const invalid = w.save()
    invalid.state.people[0].glance!.rhythm = 180
    assert.throws(() => new World(invalid))
    const again = new World(w.save())
    w.advance(84)
    again.advance(84)
    assert.deepEqual(w.save(), again.save())
    assert.equal(p.glance, undefined)
  }
})

test('reject malformed glances and allow an explicit look to interrupt before a new exposure', () => {
  const { w, p, sample } = walk()
  assert.ok(sample())
  const data = w.save()
  data.state.people[0].glance!.passing = 999
  assert.throws(() => new World(data))
  w.fixate(p.id, { pitch: 0.25, yaw: -0.21 }, 30)
  assert.equal(p.glance, undefined)
  assert.equal(sample(), false)
})
