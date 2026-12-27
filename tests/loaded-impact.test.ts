import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { carriedBox, held } from '../src/world/geometry.ts'
import type { Item } from '../src/world/types.ts'
import { directStep } from '../src/world/sequence.ts'
import setting from './fixtures/carry.json' with { type: 'json' }

function raised(round = false, legacy = false, stack = false) {
  const items: Item[] = structuredClone(setting.room.items)
  Object.assign(items[1], {
    width: 0.075,
    depth: 0.075,
    height: 0.1,
    friction: 0.42,
    ...(round ? { shape: 'cylinder' } : {}),
  })
  if (stack) {
    items[1].bearingKg = 0.2
    items.push({
      ...items[1],
      id: 'upper',
      kg: 0.08,
      height: 0.025,
      width: 0.046,
      depth: 0.046,
      location: { at: { x: 0, y: 1.15, z: 0.086 } },
    })
    items.push({ ...items[2], id: 'nearby', location: { at: { x: 0.089, y: 1.05, z: 0.058 } } })
  }
  const w = new World({
    ...structuredClone(setting.room),
    items,
    people: structuredClone(setting.stations),
    carryLoads: true,
    interoception: true,
    lowReach: true,
    balanced: true,
    planted: true,
    dynamics: true,
    momentum: true,
    pivots: true,
    inertia: true,
    loadDynamics: legacy ? true : 'impacts',
  })
  w.enqueue('a', { action: 'reach', hand: 'right', at: { x: 0.087, y: 1.05, z: 0.156 } })
  w.advance(183)
  assert.ok(w.state.items.every((i) => 'owner' in i.location))
  return w
}

const lost = (w: World) => w.events.filter((e) => e.kind === 'transfer' && e.release === 'slip')
function incoming(w: World, d: number, off = 0, speed = 4) {
  const load = w.state.items[1],
    b = carriedBox(w.state, load)!
  const radius = 0.0235
  // Ballistic arc with a horizontal tangent at the centre of the load.
  const seconds = (d - b.width / 2 - radius) / speed
  const item: Item = {
    id: 'moving',
    label: 'sample',
    width: 2 * radius,
    depth: 2 * radius,
    height: 2 * radius,
    grip: 0.032,
    color: 0x9f7944,
    kg: 0.115,
    location: {
      at: { x: b.x - d, y: b.y + b.height / 2 - radius - 0.5 * 9.81 * seconds ** 2, z: b.z + off },
    },
    momentum: {
      velocity: { x: speed, y: 9.81 * seconds, z: 0 },
      angular: { x: 0, y: 0, z: 0 },
      quiet: 0,
    },
  }
  w.state.items.push(item)
  return item
}
function strike(w: World) {
  const [base, load] = w.state.items
  const start = w.state.tick
  do w.step()
  while (!load.momentum && w.state.tick < start + 22)
  assert.ok(load.momentum)
  assert.equal(held(w.state, w.body('a'), 'right'), base)
  return load.momentum
}

test('horizontal momentum and restitution when a carried load is struck at different substep times', () => {
  const distances = [
    0.23, 0.26, 0.29, 0.3, 0.34, 0.36, 0.41, 0.44, 0.45, 0.49, 0.53, 0.56, 0.6, 0.61, 0.64, 0.67,
    0.71, 0.73,
  ]
  for (const round of [true, false]) {
    const saved = raised(round).save()
    for (const d of distances) {
      const w = new World(structuredClone(saved))
      const item = incoming(w, d)
      for (const i of w.state.items) i.friction = 0
      const a = strike(w).velocity,
        b = item.momentum!.velocity,
        target = w.state.items[1]
      assert.equal(lost(w).length, 1)
      assert.ok(Math.abs(item.kg * b.x + target.kg * a.x - 4 * item.kg) < 0.0001)
      assert.ok(Math.abs(item.kg * b.z + target.kg * a.z) < 0.0001)
      assert.ok(Math.abs((a.x - b.x) / 4 - 0.16) < 0.03)
      assert.equal(w.state.items[0].supportVelocity, undefined)
      assert.equal(
        w.events.filter((e) => e.tick === w.state.tick && e.kind === 'noise' && e.sound === 'knock')
          .length,
        1,
      )
    }
  }
})

test('tangential offset changes spin and reversing the offset reverses angular motion', () => {
  for (const sign of [-1, 1]) {
    const w = raised()
    incoming(w, 0.44, 0.031 * sign)
    for (const i of w.state.items) i.friction = 0
    assert.ok(strike(w).angular.y * sign > 21)
  }
})

test('a near miss and an old fixed-load recording keep every link intact', () => {
  for (const legacy of [false, true]) {
    const w = raised(false, legacy)
    const item = incoming(w, 0.41, legacy ? 0 : 0.115)
    w.advance(9)
    assert.equal(lost(w).length, 0)
    assert.equal('loadOffset' in w.state.items[1].location, true)
    assert.equal(item.momentum!.velocity.x < 0, legacy)
    assert.ok(!w.events.some((e) => e.tick > 183 && e.kind === 'touch'))
  }
})

test('a blow below an upper piece releases that piece and preserves unrelated support', () => {
  const w = raised(false, false, true)
  incoming(w, 0.41)
  strike(w)
  const [base, item, upper, other] = w.state.items
  assert.ok('at' in item.location && 'at' in upper.location)
  assert.ok('loadOffset' in other.location && base.supportVelocity)
  assert.equal(lost(w).length, 2)
  assert.doesNotThrow(() => new World(w.save()))
})

test('a moving support imparts its prior velocity and a mid-flight save replays exactly', () => {
  for (const round of [false, true]) {
    const w = raised(round)
    w.enqueue('a', directStep(w.body('a'), 0.74, 0)!)
    w.advance(29)
    const [base, load] = w.state.items
    const before = base.supportVelocity!.x
    assert.ok(before < -0.54)
    const item = incoming(w, 0.4, 0, 4 - before)
    for (const i of w.state.items) i.friction = 0
    const momentum = before * load.kg + item.kg * item.momentum!.velocity.x
    w.advance(2)
    assert.equal(lost(w).length, 0)
    const replay = new World(JSON.parse(JSON.stringify(w.save())))
    const v = strike(w).velocity
    assert.ok(Math.abs(momentum - item.kg * item.momentum!.velocity.x - v.x * load.kg) < 0.0001)
    const end = w.state.tick + 146
    for (const day of [w, replay]) day.advance(end - day.state.tick)
    assert.deepEqual(w.state, replay.state)
    assert.deepEqual(w.events, replay.events)
    assert.equal(lost(w).length, 1)
    assert.ok('at' in load.location && load.location.at.y < 0.002)
  }
})

test('an offered base remains gripped when a second person taps the load from either side', () => {
  for (const round of [false, true])
    for (const side of ['left', 'right'] as const) {
      const w = raised(round)
      w.enqueue('a', {
        action: 'offer',
        hand: 'right',
        at: { x: 0.1, y: 1.21, z: 0.06 },
        holdTicks: 200,
      })
      w.advance(114)
      w.enqueue('b', {
        action: 'strike',
        limb: 'hand',
        side,
        power: 0.22,
        toward: { x: 0.013, y: 1.27, z: -0.0475 },
      })
      w.advance(100)
      const slips = lost(w)
      const impacts = w.events.filter(
        (e) => e.kind === 'impact' && e.actor === 'b' && e.item === 'sample',
      )
      assert.equal(slips.length, 1)
      assert.equal(impacts.length, 1)
      assert.equal(slips[0].tick, impacts[0].tick)
      assert.equal(slips[0].actor, 'a')
      assert.equal(held(w.state, w.body('a'), 'right'), w.state.items[0])
      assert.ok(!w.events.some((e) => e.kind === 'fail'))
      assert.doesNotThrow(() => new World(w.save()))
    }
})
