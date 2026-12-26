import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktop, stone } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import { impulse, moving } from '../src/world/rigid.ts'
import { center, extent, onSolid, objectOrigin, rotate } from '../src/world/orientation.ts'
import { hear } from '../src/world/acoustics.ts'
import type { Item, Setup } from '../src/world/types.ts'

const at = (x: number, y = 0, z = 0) => ({ x, y, z })
function box(x: number, y: number, options: Partial<Item> = {}): Item {
  return {
    ...stone,
    kg: 0.1,
    width: 0.12,
    depth: 0.1,
    height: 0.04,
    location: { at: at(x, y) },
    ...options,
  }
}
function room(...items: Item[]): Setup {
  const s = desktop()
  s.momentum = s.dynamics = s.lowReach = true
  s.people[0].z = 1.44
  s.people[1].z = -1.55
  s.tables = []
  s.floor = { left: -3, near: 2, right: 3, far: -2 }
  s.items = items
  return s
}
const base = (i: Item) => ('at' in i.location ? i.location.at : assert.fail('not free'))
function settle(w: World, limit = 600) {
  while (moving(w.state) && w.state.tick < limit) w.step()
  assert(!moving(w.state))
  assert.deepEqual(new World(w.save()).save(), w.save())
}

test('a drop follows gravity, produces a local audible impact and rests without added energy', () => {
  for (const kg of [0.04, 1.2]) {
    const item = box(0, 1, { restitution: 0, kg })
    assert(impulse(item, at(0)))
    const w = new World(room(item))
    w.advance(20)
    const body = w.state.items[0]
    assert(Math.abs(base(body).y - (1 - 9.81 / 18)) < 0.003)
    assert(Math.abs(body.momentum!.velocity.y + 9.81 / 3) < 0.001)
    assert(!w.events.some((e) => e.kind === 'impact'))
    const restored = new World(JSON.parse(JSON.stringify(w.save())))
    settle(w)
    restored.advance(w.state.tick - restored.state.tick)
    assert.deepEqual(restored.save(), w.save())
    const hits = w.events.filter((e) => e.kind === 'impact')
    assert.equal(hits.length, 1)
    assert(Math.abs(hits[0].tick - 60 * Math.sqrt(2 / 9.81)) < 1.1)
    assert(hits[0].impulse > 3 * kg && hits[0].impulse < 5 * kg)
    assert.equal(base(body).y, 0)
    const noise = w.events.find((e) => e.kind === 'noise')!
    assert.equal(hear(w.state, w.state.people[0], noise)?.sound, 'knock')
    w.state.panels.push({ x: 0, y: 0, z: 0.7, width: 3, height: 2, depth: 0.03, loss: 80 })
    assert.equal(hear(w.state, w.state.people[0], noise), null)
    const still = structuredClone(body)
    w.advance(100)
    assert.deepEqual(body, still)
  }
})

test('sliding distance varies with friction and impulse divided by mass', () => {
  for (const friction of [0.1, 0.3, 0.6, 0.9]) {
    const item = box(0, 0, { friction })
    impulse(item, at(item.kg))
    const w = new World(room(item))
    settle(w)
    const d = base(w.state.items[0]).x
    assert(Math.abs(d - 1 / (2 * friction * 9.81)) < 0.009)
  }
})

test('an impact transfers momentum between previously independent objects', () => {
  const distances = []
  for (const kg of [0.03, 0.1, 0.3, 3]) {
    const a = box(-0.45, 0, { friction: 0.1, restitution: 0.4 })
    const b = box(0, 0, { friction: 0.1, restitution: 0.4, kg, id: 'other' })
    impulse(a, at(0.18))
    const w = new World(room(a, b))
    w.advance(11)
    assert.deepEqual(w.state.items[1], b)
    settle(w)
    const pos = base(w.state.items[1])
    assert(pos.x > 0)
    distances.push(pos.x)
    assert.equal(w.events.filter((e) => e.kind === 'noise' && e.tick === 12).length, 1)
  }
  assert.deepEqual(
    distances,
    distances.toSorted((a, b) => b - a),
  )
})

test('a sideways blow can send a load off a table and a closed partition stops it', () => {
  const item = box(0.03, 1.06, { friction: 0.12 })
  impulse(item, at(0.22))
  const s = room(item)
  s.tables = desktop().tables
  s.panels = [{ x: 0.8, y: 0, z: 0, height: 2.0, width: 0.012, depth: 3.2, loss: 40 }]
  const w = new World(s)
  let far = 0
  for (let k = 0; k < 240; k++) {
    w.step()
    const i = w.state.items[0]
    far = Math.max(far, base(i).x + extent(i).width / 2)
  }
  assert(far > 0.74 && far < 0.8)
  assert(base(w.state.items[0]).y < 0.004)
  assert(w.events.some((e) => e.kind === 'impact' && e.at.x > 0.76))
})

test('an off-centre impulse rotates a cylinder about its own mass centre and the same orientation survives a seek', () => {
  const item = box(0, 0.85, { shape: 'cylinder', width: 0.015, depth: 0.015, height: 0.17 })
  impulse(item, at(0.1), at(0, 0.88))
  assert(item.momentum!.angular.z > 0)
  const w = new World(room(item))
  w.advance(12)
  const i = w.state.items[0],
    q = i.rotation!
  assert.notEqual(q.z, 0)
  const b = base(i)
  const origin = objectOrigin(i, b)
  const offset = rotate(q, at(0, i.height / 2))
  const c = center(i, b)
  for (const axis of ['x', 'y', 'z'] as const)
    assert(Math.abs(origin[axis] + offset[axis] - c[axis]) < 1e-7)
  assert(onSolid(i, b, c, 0))
  assert(!onSolid(i, b, { ...c, y: b.y, x: c.x + 0.08 }, 0))
  const copy = new World(w.save())
  settle(w)
  copy.advance(w.state.tick - copy.state.tick)
  assert.deepEqual(copy.save(), w.save())
  assert(Math.abs(extent(i).height - i.width) < 0.002)
})

test('reject invalid shapes, positions, rotations and momentum in a checkpoint', () => {
  const i = box(0, 1)
  impulse(i, at(0))
  assert(!impulse(i, at(Infinity)))
  const w = new World(room(i))
  w.step()
  for (const bad of [
    { momentum: { ...i.momentum, angular: at(NaN) } },
    { rotation: { x: 1, y: 1, z: 1, w: 2 } },
    { restitution: 1.1 },
    { rollingFriction: -1 },
    { location: { owner: 'reader', hand: 'left' } },
    { location: { at: at(0, -1) } },
  ]) {
    const save = w.save()
    Object.assign(save.state.items[0], bad)
    assert.throws(() => new World(save), /rigid/)
  }
})

test('a settled piece loses support with its base and cannot hang in midair at reload', () => {
  const falling = box(0, 0.45)
  impulse(falling, at(0))
  const w = new World(
    room(falling, box(0, 0, { id: 'stand', kg: 1, width: 0.5, depth: 0.5, height: 0.24 })),
  )
  settle(w)
  const piece = w.state.items[0]
  assert(Math.abs(base(piece).y - 0.24) < 0.002)
  const invalid = w.save()
  invalid.state.items.pop()
  assert.throws(() => new World(invalid), /Unsupported/)
  assert(impulse(w.state.items[1], at(3)))
  w.advance(120)
  assert(base(piece).y < 0.002)
  settle(w)
})

test('a nearby drop leaves room for the walker to step back', () => {
  const falling = box(-0.123, 0.5, { location: { at: at(-0.123, 0.5, 1.17) } })
  impulse(falling, at(0))
  const w = new World(room(falling))
  settle(w)
  assert(w.enqueue('reader', { action: 'walk', to: { x: -0.123, z: 1.65 } }))
  w.advance(120)
  assert(w.body('reader').z > 1.61)
})

test('turn toward an audible knock using coarse direction only, with a delayed glance', () => {
  function hearing(x: number, loss: number, fixated = false) {
    const item = box(x, 1)
    impulse(item, at(0))
    const scene = room(item)
    scene.responsive = true
    scene.people[0] = { id: 'listener', x: 0, z: 0.1, yaw: Math.PI }
    scene.panels = [{ x: 0.47, y: 0, z: 0, width: 0.02, height: 2.2, depth: 2, loss }]
    const w = new World(scene),
      p = w.body('listener')
    if (fixated) w.fixate('listener', { yaw: 0, pitch: 0 }, 110)
    w.advance(28)
    const noise = w.events.find((e) => e.kind === 'noise')!
    assert(noise)
    const sound = hear(w.state, p, noise)
    const initial = p.gaze.yaw
    const glance = structuredClone(p.glance)
    const replay = new World(w.save())
    w.advance(40)
    replay.advance(40)
    assert.deepEqual(replay.save(), w.save())
    return { sound, glance, initial, yaw: p.gaze.yaw }
  }
  const near = hearing(0.93, 8),
    far = hearing(1.34, 8)
  assert.deepEqual(near, far)
  assert.equal(near.initial, 0)
  assert(near.glance!.start > near.sound!.tick)
  assert(near.yaw < -0.6)
  assert.deepEqual(hearing(1, 65), { sound: null, glance: undefined, initial: 0, yaw: 0 })
  assert.equal(hearing(1, 8, true).glance, undefined)
})
