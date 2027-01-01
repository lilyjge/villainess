import assert from 'node:assert/strict'
import { test } from 'node:test'
import { hall } from '../src/core/plan.ts'
import { crossing, start } from '../src/content/physical.ts'
import { passageClock, passageStudies } from '../src/content/passage.ts'
import { reactions } from '../src/physical/contact.ts'
import { sub } from '../src/physical/schema.ts'
import type { PhysicalWorld } from '../src/physical/world.ts'

const [gate, west, blocked, interrupted, fall] = passageStudies
const { interrupt, stop, resume, finish } = passageClock

test('the carrier receives the same requests across the two doorways and the obstruction', () => {
  const original = crossing()
  assert.equal(original.fixture.people[0].balance, undefined)
  assert.equal(original.duration, 545)
  assert.deepEqual(gate.commands, west.commands)
  assert.deepEqual(gate.commands, blocked.commands)
  assert.deepEqual(gate.fixture.objects, blocked.fixture.objects)
  assert.notDeepEqual(gate.fixture.objects![0].size, west.fixture.objects![0].size)
  for (const s of passageStudies) {
    assert(s.fixture.people.every((p) => p.fingers && p.eyes && p.balance === 'delayed'))
    assert(!s.fixture.objects![0].fixed)
    assert.deepEqual(
      s.commands.filter((c) => c.kind !== 'off'),
      gate.commands,
    )
    assert.deepEqual(s.disturbances, [])
  }
  assert.deepEqual(interrupted.commands.at(-1), {
    actor: 0,
    at: interrupt,
    kind: 'off',
    system: 'stride',
    duration: stop - interrupt,
  })
  assert.equal(fall.commands.at(-1)?.kind, 'off')
})

function supported(w: PhysicalWorld) {
  const contact = reactions(w, 0)
  const parts = [...contact.keys()]
  assert(parts.some((name) => /^p0_Thumb(Tip)?_R$/.test(name)))
  assert(parts.some((name) => /^p0_(Index|Middle|Ring|Little)(Tip)?_R$/.test(name)))
  assert(w.at('loose0')[1] > 1.1)
}

test('the loose cylinder and rectangular block stop in the hand, then clear the openings', () => {
  for (const s of [gate, west]) {
    const w = start(s)
    const past = () => (s === west ? w.at('loose0')[0] + 2.65 : hall.arch.z - w.at('loose0')[2])
    try {
      assert.equal(w.model.neq, 0)
      w.advance(resume - 30)
      supported(w)
      const pause = w.at('loose0')
      for (let i = 0; i < 30; i++) {
        assert(!w.drive(0).swing)
        w.step()
        assert(Math.hypot(...sub(w.at('loose0'), pause)) < 0.02)
      }
      assert(past() < 0)
      assert(w.drive(0).swing)
      supported(w)
      w.advance(finish - resume)
      assert(past() > 0.35)
      assert(w.at('p0_Hips')[1] > 0.94)
      assert.equal(w.commands.length, gate.commands.length)
      supported(w)
    } finally {
      w.free()
    }
  }
})

test('a screen stops the same attempt without cancelling the walk commands', () => {
  const w = start(blocked)
  try {
    w.advance(finish)
    assert(w.at('loose0')[2] > hall.arch.z)
    assert(w.at('p0_Hips')[1] < 0.4)
    assert(w.commands.filter((c) => c.kind === 'step').every((c) => c.cancelled === undefined))
  } finally {
    w.free()
  }
})

test('a mid-stride suspension preserves grip but shortens travel, a power cut drops the load', () => {
  for (const s of [interrupted, fall]) {
    const w = start(s)
    try {
      w.advance(finish)
      const [, y, z] = w.at('loose0')
      assert(z > hall.arch.z)
      if (s === interrupted) {
        supported(w)
        assert(z - hall.arch.z < 0.08 && w.at('p0_Hips')[1] > 0.94)
      } else {
        assert(y < 0.1 && w.at('p0_Hips')[1] < 0.4)
      }
    } finally {
      w.free()
    }
  }
})
