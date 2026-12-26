import test from 'node:test'
import assert from 'node:assert/strict'
import { JointLook } from '../src/agent/joint-look.ts'
import type { DirectionCue } from '../src/perception/gesture.ts'
import { World } from '../src/world/world.ts'

function study() {
  const w = new World({
    floor: { left: -4, right: 4, near: 4, far: -4 },
    responsive: true,
    socialGaze: 'motion',
    pacedSpeech: true,
    people: [{ id: 'listener', x: 0, z: 1, yaw: Math.PI, gaze: { yaw: 0.06, pitch: 0.045 } }],
    tables: [],
    cases: [],
    items: [],
    panels: [],
  })
  const p = w.body('listener')
  const look = new JointLook(17)
  const cue: DirectionCue = { point: { x: 0, y: 1.54, z: -1.3 }, bearing: -Math.PI, side: 1 }
  const show = (t: number, ...visible: DirectionCue[]) => {
    w.advance(t - w.state.tick)
    return look.observe(p, t, () => visible)
  }
  return { w, p, look, cue, show }
}
test('only repeats of one stable direction prompt a look', () => {
  for (const other of ['none', 'crowd', 'opposite', 'different place', 'stale', 'same exposure']) {
    const { p, cue, show } = study()
    assert.equal(show(0, cue), false)
    assert.equal(
      show(
        other === 'stale' ? 24 : other === 'same exposure' ? 0 : 10,
        ...(other === 'none'
          ? []
          : other === 'crowd'
            ? [cue, cue]
            : other === 'opposite'
              ? [{ ...cue, side: -1 as const }]
              : other === 'different place'
                ? [{ ...cue, point: { ...cue.point, x: 0.3 } }]
                : [cue]),
      ),
      false,
    )
    assert.equal(p.glance, undefined)
  }
})

test('a saved glance has a direction, lasts briefly and can be overridden', () => {
  const { p, w, cue, show } = study()
  const gaze = { ...p.gaze }
  show(0, cue)
  assert.ok(show(10, cue))
  assert.ok(p.glance?.indicated)
  assert.equal(p.glance.patch, undefined)
  const copy = new World(w.save())
  const saved = w.save()
  saved.state.people[0].glance!.indicated = 120
  assert.throws(() => new World(saved), /glance/)
  w.advance(22)
  copy.advance(22)
  assert.deepEqual(w.save(), copy.save())
  assert.ok(p.gaze.yaw > 0.7)
  assert.equal(w.fixate(p.id, { yaw: -0.62, pitch: 0.07 }, 54), true)
  assert.equal(p.glance, undefined)
  assert.equal(show(60, cue), false)
  assert.ok(p.gaze.yaw < -0.55)
  copy.advance(90)
  assert.deepEqual(copy.body(p.id).gaze, gaze)
  assert.equal(show(140, cue), false)
  assert.equal(show(150, cue), false)
  // Look back within range after the deliberate look aside.
  w.enqueue(p.id, { action: 'look', gaze })
  assert.equal(show(400, cue), false)
  assert.equal(show(410, cue), true)
})

test('my own speech, gaze, work or walking has priority over a gesture', () => {
  for (const action of ['speak', 'fixate', 'reach', 'walk']) {
    const { p, w, look, cue, show } = study()
    show(0, cue)
    if (action === 'speak') w.say(p.id, { volume: 'normal', text: 'Just a moment please.' })
    if (action === 'fixate') w.fixate(p.id, { yaw: 0.18, pitch: 0.07 }, 50)
    if (action === 'reach')
      w.enqueue(p.id, { action: 'reach', hand: 'left', at: { x: 0, y: 1.2, z: 0.6 } })
    if (action === 'walk') w.enqueue(p.id, { action: 'walk', to: { x: 0, z: -2.35 } })
    w.advance(10)
    assert.equal(
      look.observe(p, 10, () => {
        throw Error('unnecessary capture')
      }),
      false,
    )
    assert.equal(p.glance, undefined)
  }
})
