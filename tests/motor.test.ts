import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  advanceTarget,
  steer,
  travel,
  validTarget,
  type Drive,
  type MotionTarget,
} from '../src/core/motor.ts'
import { ease } from '../src/core/plan.ts'
import { handDrive } from '../src/world/correction.ts'

// Two clocks, two actuator origins. The same driver can steer an ankle
// moving toward a low target or a wrist approaching a high one. Contact
// and any physical consequence are outside this kinematic test.
test('different limbs can use the same delayed correction and spatial trajectory', () => {
  for (const [drive, rest, to] of [
    [handDrive, { x: -0.2, y: 1.2, z: 0.15 }, { x: -0.15, y: 1, z: 0.48 }],
    [
      { duration: 32, latency: 4, maxStep: 0.021, radius: 0.22 },
      { x: 0.05, y: 0.07, z: -0.02 },
      { x: 0.12, y: 0.1, z: 0.34 },
    ],
  ] as const satisfies readonly [
    Drive,
    { x: number; y: number; z: number },
    { x: number; y: number; z: number },
  ][]) {
    const input: MotionTarget = { start: 250 }
    const cue = { target: { ...to, x: to.x + 0.081 }, velocity: { x: 0, y: 0, z: 0 } }
    assert.equal(steer(input, to, 256, cue, drive), 'adjust')
    const copy = structuredClone(input)
    assert(validTarget(copy, to, 256, drive))
    let before = rest as { x: number; y: number; z: number }
    for (let i = 7; i <= drive.duration; i++) {
      advanceTarget(copy, to, 250 + i, drive)
      if (i < 6 + drive.latency) assert.equal(copy.contactAt, undefined)
      const t = ease(i / drive.duration)
      const point = travel(rest, copy.contactAt ?? to, t, 0.058 * Math.sin(t * Math.PI))
      if (i > 7)
        assert(Math.hypot(point.x - before.x, point.y - before.y, point.z - before.z) < 0.05)
      before = point
    }
    assert(Math.abs(before.x - cue.target.x) < 0.001)
    assert(Math.abs(before.z - to.z) < 0.001)
    assert.equal(copy.correction, undefined)
  }
})
