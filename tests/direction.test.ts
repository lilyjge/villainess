import { test } from 'node:test'
import assert from 'node:assert/strict'
import { angle, distance } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'
import { directStep } from '../src/world/sequence.ts'
import { feetReady, limb } from '../src/world/footing.ts'
import { motor } from '../src/perception/actions.ts'
import type { Projections } from '../src/perception/projection.ts'

const floor = { left: -12, right: 12, near: 12, far: -12 }
const room = {
  floor,
  people: [{ id: 'self', x: 0, z: 0, yaw: 0, gaze: { yaw: 0.38, pitch: 0.43 } }],
  cases: [],
  panels: [],
  items: [],
  tables: [],
  momentum: true,
  pivots: true,
  inertia: true,
  planted: true,
  balanced: true,
  interoception: true,
  eyeHead: true,
  responsive: true,
  passing: 'yield' as const,
}
function walk(yaw: number, left: number, forward: number) {
  const w = new World({ ...room, people: [{ ...room.people[0], yaw }] })
  const p = w.body('self')
  const c = directStep(p, left, forward)
  assert.ok(c && c.action === 'walk' && w.enqueue(p.id, c))
  let peak = 0
  const first = structuredClone(p.gaze)
  for (let t = 0; t < 300; t++) {
    w.step()
    assert.ok(Math.abs(angle(p.yaw - yaw)) < 1e-9)
    assert.deepEqual(p.gaze, first)
    const a = limb(p, p.feet!, 'left'),
      b = limb(p, p.feet!, 'right')
    assert.ok(a.x - b.x > 0.081)
    assert.equal(Math.min(a.lift, b.lift), 0)
    if (!t && Math.abs(left) > 0.9) assert.equal(p.feet!.step?.side, left > 0 ? 'left' : 'right')
    peak = Math.max(peak, Math.hypot(p.velocity!.x, p.velocity!.z))
    if (!p.active && feetReady(p)) break
  }
  assert.equal(p.active, null)
  assert.ok(feetReady(p))
  assert.ok(distance(p, c.to) < 1e-8)
  return { peak, ticks: w.state.tick, effort: p.work!.legs }
}

test('direction constrains travel and work independently of a fixed bearing', () => {
  for (const yaw of [0, -2.63, 1.2, Math.PI]) {
    const front = walk(yaw, 0, 1.5)
    const back = walk(yaw, 0, -1.5)
    const left = walk(yaw, 1.5, 0),
      right = walk(yaw, -1.5, 0)
    assert.ok(left.peak > 0.56 && right.peak < 0.58 && Math.abs(left.peak - right.peak) < 1e-8)
    assert.ok(front.peak > back.peak && back.peak > left.peak)
    assert.ok(front.ticks < back.ticks && back.ticks < left.ticks)
    assert.ok(left.effort > 2.8 * front.effort && back.effort > front.effort)
    for (const side of [-1, 1]) {
      const diagonal = walk(yaw, side, -1)
      assert.ok(diagonal.peak > left.peak && diagonal.peak < back.peak)
    }
  }
})

test('a step uses its own starting stance in a sequence, including after a pause and reload', () => {
  const w = new World(room),
    p = w.body('self')
  const sense = motor(w, {} as Projections, p.id, new Set())
  const request = { action: 'step' as const, left: 0.65, forward: -0.23 }
  const step = sense.plan(request)!
  assert.ok(w.sequence(p.id, [{ action: 'turn', by: Math.PI / 2 }, step]))
  w.advance(55)
  assert.ok(p.x < 0 && p.z < 0)
  assert.ok(w.interrupt(p.id, 'pause'))
  w.advance(35)
  const saved = w.save()
  const copy = new World(JSON.parse(JSON.stringify(saved)))
  for (const day of [w, copy]) {
    assert.ok(day.resume(p.id))
    day.advance(160)
    const self = day.body(p.id)
    assert.ok(
      Math.abs(self.yaw - Math.PI / 2) < 1e-7 && distance(self, { x: -0.23, z: -0.65 }) < 1e-7,
    )
    assert.ok(feetReady(self))
  }
  assert.deepEqual(w.state, copy.state)
  assert.ok(!sense.attempt({ ...request, left: Infinity }))
  assert.ok(!sense.plan({ ...request, forward: 1.51 }))
  assert.ok(!sense.plan({ ...request, frame: 1 } as typeof request))
  assert.ok(!w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 2 }, holdYaw: 0 }))
  Object.assign(saved.state.people[0].paused!.remaining[0], { holdYaw: NaN })
  assert.throws(() => new World(saved), /direct step/)
})

test('a sidestep stops at contact with a person or wall without plotting a route around them', () => {
  for (const sign of [-1, 1]) {
    for (const other of [true, false]) {
      const w = new World({
        ...room,
        people: other ? [...room.people, { id: 'other', x: sign, z: 0, yaw: 0 }] : room.people,
        panels: other
          ? []
          : [{ x: sign * 0.7, z: 0, width: 0.1, depth: 1.6, height: 2.3, y: 0, loss: 42 }],
      })
      const p = w.body('self')
      assert.ok(w.enqueue(p.id, directStep(p, sign * 1.1, 0)!))
      w.advance(240)
      assert.ok(sign * p.x > 0.3 && sign * p.x <= 0.350001)
      assert.equal(p.z, 0)
      assert.equal(p.yaw, 0)
      assert.ok(feetReady(p))
      assert.equal(w.events.filter((e) => e.kind === 'fail' && e.why === 'blocked path').length, 1)
    }
  }
})
