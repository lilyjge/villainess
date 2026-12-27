import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { directStep } from '../src/world/sequence.ts'
import { balance } from '../src/world/stability.ts'
import { carriedBox } from '../src/world/geometry.ts'
import type { Item } from '../src/world/types.ts'
import { supports } from '../src/world/loads.ts'
import setting from './fixtures/carry.json' with { type: 'json' }

function setup(load: Partial<Item> = {}, level = true) {
  const items: Item[] = structuredClone(setting.room.items)
  Object.assign(items[1], load)
  return {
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
    pivots: level,
    loadDynamics: true,
  }
}
const grip = { x: 0.087, y: 1.05, z: 0.156 }
const end = { x: -2, y: 1.015, z: -1.405 }
function carry(data: ReturnType<typeof setup>) {
  const w = new World(data)
  w.enqueue('a', { action: 'reach', hand: 'right', at: grip })
  w.advance(180)
  const to = setting.places.Back
  w.enqueue('a', { action: 'walk', to, facing: to.yaw, pitch: to.pitch })
  return w
}
const slips = (w: World) => w.events.filter((e) => e.kind === 'transfer' && e.release === 'slip')
function finish(w: World) {
  w.advance(500 - w.state.tick)
  w.enqueue('a', { action: 'place', hand: 'right', at: end })
  w.advance(180)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'fail'),
    [],
  )
  assert.deepEqual(w.state.items[0].location, { at: end })
  return new World(w.save()).state.items[1]
}

test('braking in a side step or backing away can shift a load without turning the support', () => {
  for (const friction of [0.45, 0.18])
    for (const [left, forward] of [
      [-0.85, 0],
      [0.85, 0],
      [0, -0.64],
    ]) {
      const data = setup()
      data.items[0].friction = friction
      const w = new World({ ...data, inertia: true }),
        p = w.body('a')
      w.enqueue('a', { action: 'reach', hand: 'right', at: grip })
      w.advance(180)
      const cmd = directStep(p, left, forward)
      assert.ok(cmd?.action === 'walk' && w.enqueue('a', cmd))
      const yaw = p.yaw
      for (let i = 0; i < 205; i++) {
        w.step()
        assert.equal(p.yaw, yaw)
      }
      assert.deepEqual({ x: p.x, z: p.z }, cmd.to)
      assert.equal(slips(w).length, friction < 0.2 ? 1 : 0)
      for (const e of slips(w)) assert.ok(e.tick > 210)
      assert.ok('loadOffset' in w.state.items[1].location)
    }
})

test('friction, unloading and the projected pressure point bound static support', () => {
  const b = { x: 0, y: 1, z: 0, width: 0.1, height: 0.2, depth: 0.1 }
  const center = { x: 0, y: 1.1, z: 0 }
  const at = (x: number, y = 0, z = 0) => ({ x, y, z })
  assert.equal(balance(b, false, center, 0.3, at(0.3 * 9.81)), undefined)
  assert.equal(balance(b, false, center, 0.3, at(0.3 * 9.81 + 0.001)), 'slide')
  assert.equal(balance(b, false, center, 0.3, at(2, -4)), 'slide')
  assert.equal(balance(b, false, center, 0.3, at(4, 5)), undefined)
  assert.equal(balance(b, false, center, 1, at(0, -9.81)), 'lift')
  assert.equal(balance(b, false, center, 1, at(-4, 0, 4)), undefined)
  assert.equal(balance(b, true, center, 1, at(-4, 0, 4)), 'tip')
  assert.equal(balance(b, false, { ...center, x: 0.035 }, 1, at(-2)), 'tip')
})

test('same route, three surfaces. No slip, a shifted but recoverable piece, and a fall', () => {
  const dry = carry(setup())
  const surface = finish(dry)
  assert.equal(slips(dry).length, 0)
  assert.deepEqual(surface.location, { at: { ...end, y: 1.05 } })
  const smooth = setup()
  smooth.items[0].friction = 0.3
  const wet = carry(smooth)
  const moved = finish(wet)
  assert.equal(slips(wet).length, 1)
  assert.ok('at' in moved.location)
  const dx = moved.location.at.x - end.x
  assert.ok(dx < -0.005 && dx > -0.012)
  assert.equal(moved.momentum, undefined)
  const [base, top] = wet.state.items
  assert.equal(supports(wet.state)!.base.get(top), base)
  wet.enqueue('a', { action: 'reach', hand: 'right', at: { x: -1.915, y: 1.05, z: -1.346 } })
  wet.advance(165)
  assert.ok('owner' in top.location)
  assert.equal(top.location.loadOffset?.x, dx)
  const loose = carry(setup({ friction: 0.18 }))
  const fallen = finish(loose)
  assert.ok('at' in fallen.location && Math.abs(fallen.location.at.y) < 0.001)
  assert.equal(slips(loose).length, 1)
  assert.ok(loose.events.some((e) => e.kind === 'impact' && e.item === fallen.id))
  assert.ok(loose.events.some((e) => e.kind === 'noise' && e.sound === 'knock' && e.at.y < 0.1))
})

test('moving a taller load with the same mass and circular base can tip it', () => {
  const round = {
    id: 'upright',
    label: 'cylinder',
    shape: 'cylinder' as const,
    width: 0.062,
    depth: 0.062,
  }
  const low = carry(setup({ ...round, height: 0.08 }))
  finish(low)
  assert.equal(slips(low).length, 0)
  const tall = carry(setup({ ...round, height: 0.2 }))
  const i = finish(tall)
  assert.equal(slips(tall).length, 1)
  assert.ok(i.rotation && Math.abs(1 - 2 * (i.rotation.x ** 2 + i.rotation.z ** 2)) < 0.01)
  assert.ok('at' in i.location && Math.abs(i.location.at.y) < 0.001)
})

test('save just before release, replay loose and supported motion and reject invented carry velocity', () => {
  const w = carry(setup({ friction: 0.21 }))
  w.advance(101)
  const root = w.state.items[0]
  assert.ok(carriedBox(w.state, root))
  assert.ok(root.supportVelocity && Math.abs(root.supportVelocity.x) > 0.94)
  for (const x of [NaN, 4]) {
    const saved = w.save()
    saved.state.items[0].supportVelocity!.x = x
    assert.throws(() => new World(saved), /rigid/)
  }
  const invalid = w.save()
  invalid.state.items[1].supportVelocity = { x: 0, y: 0, z: 0 }
  assert.throws(() => new World(invalid), /rigid/)
  const restored = new World(JSON.parse(JSON.stringify(w.save())))
  for (let t = 0; t < 170; t++) {
    w.step()
    restored.step()
    assert.deepEqual(restored.state, w.state)
    if (t % 10 === 0) assert.doesNotThrow(() => new World({ state: w.state, events: [] }))
  }
  assert.equal(slips(w).length, 1)
  assert.deepEqual(slips(restored), slips(w))
})
