// Reproduce two-way traffic from rest on either side of a partition.
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { distance, clearance } from '../src/core/plan.ts'
function meet(width, across, offset, angle, passing, rotate = false, dz = 0.63) {
  const point = (x, z) => (rotate ? { x: z, z: -x } : { x, z })
  const yaw = rotate ? Math.PI / 2 : 0
  const walls = [1, -1].map((side) => ({
    ...point(side * (width / 2 + 1.7), 0),
    y: 0,
    width: rotate ? 0.2 : 3.4,
    depth: rotate ? 3.4 : 0.2,
    height: 3,
    loss: 30,
  }))
  const w = new World({
    floor: { left: -3.6, right: 3.6, near: 3.6, far: -3.6 },
    panels: walls,
    cases: [],
    tables: [],
    items: [],
    passing,
    momentum: true,
    pivots: true,
    planted: true,
    balanced: true,
    responsive: true,
    people: [
      { id: 'a', ...point(across, -dz - offset), yaw },
      { id: 'b', ...point(across, dz - offset), yaw: yaw + Math.PI },
    ],
  })
  const dest = [point(2.3 * angle, 3), point(0, -3)]
  const [a, b] = w.state.people
  w.enqueue('a', { action: 'walk', to: dest[0] })
  w.enqueue('b', { action: 'walk', to: dest[1] })
  let apart = Infinity,
    still = 0,
    aside = 0,
    saved
  for (let i = 0; i < 700; i++) {
    w.step()
    const d = distance(a, b)
    assert.ok(d >= clearance * 2)
    apart = Math.min(apart, d)
    if (a.active?.blocked || b.active?.blocked) still++
    if (a.active?.aside || b.active?.aside) {
      aside++
      if (aside === 16) saved = w.save()
    }

    if (!a.active && !b.active) break
  }
  return {
    count: [a, b].filter((p, i) => distance(p, dest[i]) < 1e-5).length,
    apart,
    still,
    aside,
    ticks: w.state.tick,
    w,
    saved,
  }
}

for (const width of [0.95, 1.6, 2])
  for (const rotate of [false, true]) {
    const r = meet(width, 0, 0, 0, 'adaptive', rotate)
    assert.equal(r.count, 2)
    assert.ok(r.aside > 16)
    const copy = new World(r.saved)
    copy.advance(r.ticks - copy.state.tick)
    assert.deepEqual(copy.save(), r.w.save())
    assert.ok(r.apart >= 0.65)
  }

function series(passing) {
  let cases = 0,
    pairs = 0,
    walks = 0,
    contactTicks = 0,
    nearest = Infinity
  for (const dist of [0.46, 0.63, 0.78, 0.99, 1.49, 2.18])
    for (const width of [0.95, 1.6, 2.6])
      for (const side of [-1, 0, 1])
        for (const off of [-0.19, 0, 0.19])
          for (const k of [0, 1, -1]) {
            const x = side * Math.min(0.37, width / 2 - 0.37)
            const r = meet(width, x, off, k, passing, false, dist)
            cases++
            walks += r.count
            contactTicks += r.still
            if (r.count === 2) pairs++
            nearest = Math.min(nearest, r.apart)
          }
  return { passing, cases, pairs, walks, contactTicks, nearest }
}
const earlier = series('yield'),
  now = series('adaptive')
console.log(earlier, now)
assert.ok(now.pairs > earlier.pairs * 1.25)
assert.ok(now.pairs >= 0.88 * now.cases)
assert.ok(now.walks > earlier.walks)
assert.ok(now.contactTicks < earlier.contactTicks * 0.4)
