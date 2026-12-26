import assert from 'node:assert/strict'
import test from 'node:test'
import { distance } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'
import type { Command, Spawn } from '../src/world/types.ts'

function pair(second: Omit<Spawn, 'id'>, passing = true) {
  return new World({
    floor: { left: -4, right: 4, near: 5, far: -5 },
    panels: [],
    cases: [],
    tables: [],
    items: [],
    passing,
    people: [
      { id: 'a', x: 0, z: -3, yaw: 0 },
      { id: 'b', ...second },
    ],
  })
}
const straight: Command = { action: 'walk', to: { x: 0, z: 3 } }
function traverse(w: World) {
  const [a, b] = w.state.people
  let closest = Infinity,
    turn = 0,
    earlier = 0,
    slower = false,
    firstAdjustment = Infinity
  for (let n = 0; n < 600; n++) {
    w.step()
    const d = distance(a, b)
    closest = Math.min(closest, d)
    turn += Math.abs(a.yaw - earlier)
    earlier = a.yaw
    const steer = a.active?.steering
    if (steer) {
      if (!Number.isFinite(firstAdjustment)) firstAdjustment = d
      if (steer.pace < 0.99) slower = true
    }
    if (!a.active && !b.active) break
  }
  assert.ok(!a.active && !b.active)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'touch' || e.kind === 'fail'),
    [],
  )
  assert.ok(distance(a, { x: 0, z: 3 }) < 1e-8)
  assert.equal(a.last, 'arrive')
  return { closest, turn, slower, firstAdjustment }
}

test('two walkers turn early, pass without touching and recover their original paths', () => {
  const w = pair({ x: 0, z: 3, yaw: Math.PI })
  w.enqueue('a', straight)
  w.enqueue('b', { action: 'walk', to: { x: 0, z: -3 } })
  const r = traverse(w)
  assert.ok(r.closest > 0.75 && r.firstAdjustment > 1.55 && r.turn < 2.4)
  assert.equal(w.body('b').z, -3)
  assert.ok(w.state.tick < 420)
})
test('crossing walkers adjust pace and a parallel traveller needs no detour', () => {
  const crossing = pair({ x: -3, z: 0, yaw: Math.PI / 2 })
  crossing.enqueue('a', straight)
  crossing.enqueue('b', { action: 'walk', to: { x: 3, z: 0 } })
  const r = traverse(crossing)
  assert.ok(r.slower && r.closest > 0.8)
  const parallel = pair({ x: 1.13, z: -3, yaw: 0 })
  parallel.enqueue('a', straight)
  parallel.enqueue('b', { action: 'walk', to: { x: 1.13, z: 3 } })
  assert.equal(traverse(parallel).firstAdjustment, Infinity)
})
test('a stationary person can be passed, and replay preserves the temporary heading', () => {
  const w = pair({ x: 0, z: 0, yaw: Math.PI })
  w.enqueue('a', straight)
  while (!w.body('a').active?.steering && w.state.tick < 200) w.step()
  assert.ok(w.body('a').active?.steering)
  const copy = new World(w.save())
  const r = traverse(w)
  assert.ok(r.closest > 0.68)
  traverse(copy)
  assert.deepEqual(w.save(), copy.save())
})
test('a landmark permits an adjacent stop while a precise aim cannot count a miss as arrival', () => {
  for (const allowNear of [false, true]) {
    const w = pair({ x: 0, z: 0, yaw: Math.PI })
    w.enqueue('a', { action: 'walk', to: { x: 0, z: 0 }, facing: 0, allowNear })
    w.advance(600)
    const a = w.body('a')
    assert.equal(a.active, null)
    assert.equal(a.last === 'arrive', allowNear)
    assert.equal(
      w.events.some((e) => e.kind === 'fail'),
      !allowNear,
    )
    if (allowNear) assert.ok(distance(a, w.body('b')) < 0.85)
  }
})
test('a door, facing away, or looking up blocks anticipatory steering', () => {
  for (const condition of ['wall', 'away', 'up', 'open']) {
    const w = pair({ x: 0, z: -1, yaw: Math.PI })
    const a = w.body('a')
    if (condition === 'wall')
      w.state.panels.push({
        x: 0,
        y: 0,
        z: -2,
        width: 5,
        depth: 0.1,
        height: 3,
        open: false,
        loss: 35,
      })
    if (condition === 'away') a.gaze.yaw = -1.15
    if (condition === 'up') a.gaze.pitch = -0.8
    w.enqueue('a', straight)
    w.step()
    assert.equal(!!a.active?.steering, condition === 'open')
  }
})
