import assert from 'node:assert/strict'
import { test } from 'node:test'
import { handoff } from '../src/content/manipulation.ts'
import { start } from '../src/content/physical.ts'
import { sharingClock, sharingStudies } from '../src/content/sharing.ts'
import { skinDigit } from '../src/physical/hand.ts'
import { totalMass } from '../src/physical/schema.ts'
import type { PhysicalWorld } from '../src/physical/world.ts'

const [level, raised, block, open] = sharingStudies
const { settle, release, interrupt } = sharingClock

// Check each force directly from the signed contact vectors, including
// fingers pressing down. Require the payload above and no other support.
function support(w: PhysicalWorld) {
  const tray = w.body('loose0'),
    load = w.body('loose1'),
    ids = w.model.geom_bodyid
  const up = [0, 0],
    pads = [0, 0, 0, 0]
  let payload = 0
  for (const c of w.contacts) {
    const a = ids[c.a],
      b = ids[c.b]
    if (a !== tray && b !== tray) continue
    const other = a === tray ? b : a
    const force = (a === tray ? -1 : 1) * c.vector[1]
    if (other === load) {
      payload -= force
      continue
    }
    const person = /^p([01])_(.*)$/.exec(w.names[other])
    assert(person && skinDigit.test(person[2]), 'Only digits may support the tray')
    const actor = Number(person[1]),
      digit = person[2]
    up[actor] += force
    pads[2 * actor + Number(digit.endsWith('_R'))] |= digit.startsWith('Thumb') ? 1 : 2
  }
  assert(payload > 1)
  return { up, pads }
}

test('the comparisons retain the loose tray, motors and first handoff study', () => {
  const original = handoff()
  assert.equal(original.duration, 420)
  assert.equal(original.fixture.people[0].balance, 'joints')
  assert.deepEqual(raised.commands, block.commands)
  assert.deepEqual(level.fixture.objects, raised.fixture.objects)
  assert.deepEqual(
    level.commands,
    raised.commands.filter((c) => c.at !== 194),
  )
  assert.deepEqual(
    raised.commands,
    open.commands.filter((c) => c.at !== interrupt),
  )
  for (const s of sharingStudies) {
    assert(s.fixture.objects!.every((o) => !o.fixed))
    assert(
      s.fixture.people.every((p) => p.fingers && p.balance === 'delayed' && p.senseDelay === 1),
    )
    assert.deepEqual(s.disturbances, [])
  }
})

test('both people bear at least a fifth of the load before the receiver carries it alone', () => {
  for (const [original, substeps] of [
    [raised, 12],
    [block, 24],
  ] as const) {
    const s = structuredClone(original)
    s.fixture.substeps = substeps
    const weight = 9.81 * s.fixture.objects!.reduce((sum, p) => sum + totalMass(p), 0)
    const w = start(s)
    try {
      assert.equal(w.model.neq, 0)
      w.advance(settle)
      while (w.tick < release) {
        const { up, pads } = support(w)
        assert.deepEqual(pads, [3, 3, 3, 3])
        assert(up.every((n) => n > 0.2 * weight))
        assert(Math.abs(up[0] + up[1] - weight) < 0.05 * weight)
        assert(w.at('loose1')[1] > 1.14)
        w.step()
      }
      w.advance(30)
      const { up, pads } = support(w)
      assert.deepEqual(pads, [0, 0, 3, 3])
      assert(up[0] === 0 && Math.abs(up[1] - weight) < 0.05 * weight)
      assert(w.at('loose1')[1] > 1.14)
    } finally {
      w.free()
    }
  }
})

test('four hands can oppose without sharing and an early opening loses the transfer', (t) => {
  const control = start(level),
    interrupted = start(open)
  t.after(() => {
    control.free()
    interrupted.free()
  })
  for (const w of [control, interrupted]) {
    w.advance(interrupt - 4)
    const { up, pads } = support(w)
    assert.deepEqual(pads, [3, 3, 3, 3])
    assert(w === control ? up[1] < 0 : up[1] > 2)
    w.advance(release + 30 - w.tick)
  }
  assert(support(control).up[1] > 7)
  assert(interrupted.at('loose0')[1] < 1 && interrupted.at('loose1')[1] < 1.06)
  assert(interrupted.at('p1_Hips')[1] > 0.94)
})
