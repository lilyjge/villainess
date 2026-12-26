import { test } from 'node:test'
import assert from 'node:assert/strict'
import { hz, speed } from '../src/core/gait.ts'
import { brakingLimit, walkingLimits, rolling } from '../src/core/walking.ts'
import { distance, type Point } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'

const room = () => ({
  floor: { left: -12, right: 12, near: 12, far: -12 },
  tables: [],
  items: [],
  panels: [],
  cases: [],
  people: [{ id: 'self', x: 0, z: 0, yaw: 0 }],
  momentum: true,
  planted: true,
  interoception: true,
})

function trace(to: Point, trail: Point[] = []) {
  const w = new World(room()),
    p = w.body('self')
  w.enqueue(p.id, { action: 'walk', to, trail })
  let previous = { x: 0, z: 0 }
  const samples = []
  for (let i = 0; i < 1200; i++) {
    const { x, z } = p
    w.step()
    const velocity = { x: hz * (p.x - x), z: hz * (p.z - z) }
    const a = hz * distance(velocity, previous)
    samples.push({ x: p.x, z: p.z, speed: Math.hypot(velocity.x, velocity.z), a })
    previous = velocity
    if (!p.active && !rolling(p) && !samples.at(-1)!.speed) break
  }
  assert.ok(samples.length < 1200)
  assert.equal(p.last, 'arrive')
  assert.ok(distance(p, to) < 1e-7)
  assert.ok(!w.events.some((e) => e.kind === 'fail'))
  return samples
}

test('the discrete stopping bound reaches the goal with no residual velocity', () => {
  for (const rate of [30, 60, 90, 120])
    for (const length of [0.00001, 0.017, 0.4, 1.2, 4.5]) {
      const { brake } = walkingLimits
      const initial = brakingLimit(length, 1 / rate, brake)
      let d = 0
      for (let v = initial; v > 0; v -= brake / rate) d += v / rate
      assert.ok(Math.abs(length - d) < 1e-9)
    }
})

test('short trips have lower peak speeds and bend the same acceleration curve as long ones', () => {
  const trips = [0.04, 0.13, 0.34, 0.48, 1.3, 4].map((z) => trace({ x: 0, z }))
  const peaks = trips.map((s) => Math.max(...s.map((r) => r.speed)))
  for (const path of trips) {
    assert.ok(path.every((v) => v.speed <= speed + 1e-8 && v.a <= walkingLimits.brake + 1e-6))
    assert.ok(Math.abs(path[0].a - walkingLimits.push) < 1e-8)
    assert.equal(path.at(-1)!.speed, 0)
  }
  assert.ok(peaks.slice(1, 5).every((v, i) => v > peaks[i]))
  assert.ok(Math.abs(peaks[5] - speed) < 1e-8)
})

test('a turn slows the approach while extra points on a straight path preserve pace', () => {
  const bend = { x: 0, z: 3 }
  const straight = trace({ x: 0, z: 6 }, [bend])
  const curved = trace({ x: -3, z: 3 }, [bend])
  for (const path of [straight, curved])
    assert.ok(path.every((v) => v.a <= walkingLimits.redirect + 1e-5))
  assert.ok(straight.filter((q) => distance(q, bend) < 0.1).every((q) => q.speed > 1))
  assert.ok(curved.some((q) => distance(q, bend) < 0.025 && q.speed < 0.18))
  assert.ok(curved.length > straight.length)
})

test('a cancellation spends stopping distance and postpones stationary work through a save', () => {
  const w = new World(room()),
    p = w.body('self')
  w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 10 } })
  w.advance(hz * 2)
  const from = p.z
  assert.ok(Math.abs(p.velocity!.z - speed) < 1e-7)
  w.cancel(p.id)
  w.enqueue(p.id, { action: 'bow', lowerEyes: true })
  w.advance(7)
  const other = new World(w.save())
  assert.equal(p.active, null)
  assert.ok(rolling(p) && p.z > from)
  for (let i = 0; i < hz; i++) {
    w.step()
    other.step()
    assert.deepEqual(w.state, other.state)
    if (rolling(p)) assert.equal(p.active, null)
  }
  const expected = speed ** 2 / (2 * walkingLimits.halt)
  assert.ok(Math.abs(p.z - from - expected) < speed / hz)
  assert.ok(!rolling(p))
  assert.equal(w.body('self').active?.command.action, 'bow')
  for (const x of [Infinity, NaN, 2]) {
    const bad = w.save()
    bad.state.people[0].velocity!.x = x
    assert.throws(() => new World(bad), /ground velocity/)
  }
})

test('a barrier stops residual travel even outside the original command', () => {
  const w = new World({
    ...room(),
    panels: [{ x: 0, z: 2, width: 4, depth: 0.1, height: 2, y: 0, loss: 10 }],
  })
  const p = w.body('self')
  w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 5 }, trail: [] })
  while (p.z < 1.54 && w.state.tick < 120) w.step()
  const from = p.z
  assert.ok(p.velocity!.z > 1)
  w.cancel(p.id)
  w.advance(40)
  assert.ok(p.z > from && p.z < 1.64)
  assert.ok(!rolling(p))
})
