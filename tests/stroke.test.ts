import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktop, stone } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import { moving, collide } from '../src/world/rigid.ts'
import { held, resting } from '../src/world/geometry.ts'
import type { Item, Hand, StrokeCommand, XYZ } from '../src/world/types.ts'
import { strokeScene } from './stroke-scene.ts'

function perform(
  mode: 'hand' | 'foot' | 'release',
  power: number,
  side: Hand = 'right',
  kg = 0.15,
  mod: Partial<Item> = {},
) {
  const { setup, command } = strokeScene(mode, power, side, kg, mod)
  const w = new World(setup)
  assert(w.enqueue('reader', command))
  return w
}
const at = (w: World) => resting(w.state.items[0])!
const hit = (w: World) => w.events.filter((e) => e.kind === 'impact' && e.actor === 'reader')
const transfers = (w: World) => w.events.filter((e) => e.kind === 'transfer')

test('an opening grip launches from its moving socket and a heavier load travels less', () => {
  for (const side of ['left', 'right'] as const) {
    const distances = []
    for (const kg of [0.03, 0.1, 0.6, 2.9]) {
      const w = perform('release', 0.75, side, kg)
      w.advance(23)
      const p = w.body('reader')
      assert(p.steady?.[side])
      const grip = p.steady[side]
      const copy = new World(w.save())
      w.step()
      assert(!held(w.state, p, side))
      assert.equal(transfers(w).length, 1)
      const released = transfers(w)[0].to
      assert('at' in released)
      assert.equal(released.at.z, grip.z)
      assert(Math.abs(released.at.y + stone.height - grip.y) < 1e-7)
      assert(at(w).z > grip.z)
      assert((w.state.items[0].momentum?.velocity.y ?? 0) > 0)
      w.advance(200)
      copy.advance(201)
      assert.deepEqual(w.save(), copy.save())
      assert(!moving(w.state))
      distances.push(at(w).z)
    }
    assert(distances.every((x, i) => !i || x < distances[i - 1]))
  }
})

test('release with no drive simply lets go, once, including a stack', () => {
  const { setup, command } = strokeScene('release', 0)
  setup.carryLoads = true
  const item = setup.items[0]
  item.bearingKg = 0.8
  item.width = item.depth = 0.18
  const initial = new World(setup).save()
  initial.state.people[0].steady = { right: { x: -0.24, y: 1.22, z: 0.275 } }
  initial.state.items.push({
    ...stone,
    id: 'sample2',
    location: { owner: 'reader', hand: 'right', loadOffset: { x: 0.015, y: item.height, z: 0 } },
  })
  const w = new World(initial)
  assert(w.enqueue('reader', command))
  w.advance(8)
  assert.equal(transfers(w).length, 2)
  for (const piece of w.state.items) {
    const v = piece.momentum!.velocity
    assert(v.y < 0 && Math.abs(v.z) < 1e-6)
  }
  w.cancel('reader')
  w.advance(180)
  assert.equal(transfers(w).length, 2)
  assert(w.state.items.every((i) => 'at' in i.location))
  assert.deepEqual(new World(w.save()).save(), w.save())
})

test('the same stroke transfers momentum from either hand or foot without attaching to the object', () => {
  for (const limb of ['hand', 'foot'] as const)
    for (const side of ['left', 'right'] as const) {
      const results = []
      for (const power of [0, 0.3, 1]) {
        const w = perform(limb, power, side)
        w.advance(18)
        const copy = new World(w.save())
        w.advance(166)
        copy.advance(166)
        assert.deepEqual(copy.save(), w.save())
        assert.deepEqual(new World(w.save()).save(), w.save())
        assert.equal(transfers(w).length, 0)
        assert.equal(hit(w).length, 1)
        assert.equal(
          w.events.filter((e) => e.tick === hit(w)[0].tick && e.kind === 'noise').length,
          1,
        )
        const t = w.events.find((e) => e.kind === 'touch')
        assert.equal(t?.touch.site, limb === 'hand' ? side + ' hand' : 'feet')
        results.push(at(w).z)
        if (limb === 'hand') assert.equal(at(w).y, power === 1 ? 0 : 1.06)
      }
      assert(results[0] > 0.415 && results[1] > results[0] && results[2] > results[1])
    }
})

test('a held load, an occluder or a moved target changes the physical outcome', () => {
  for (const limb of ['foot', 'hand'] as const) {
    const { setup, command } = strokeScene(limb, 0.7)
    const w = new World(setup)
    w.enqueue('reader', command)
    w.advance(12)
    w.state.items[0].location = { at: { x: 0.25, y: limb === 'foot' ? 0 : 1.06, z: 0.415 } }
    w.advance(100)
    assert.equal(hit(w).length, 0)
    if (limb === 'foot') assert.equal(w.events.find((e) => e.kind === 'fail')?.why, 'miss')
    else {
      const knock = w.events.find((e) => e.kind === 'noise')
      assert(knock && Math.abs(knock.at.y - setup.tables[0].height) < 0.001)
    }
    const other = new World(setup)
    // Another actor could close a screen after an aim was selected.
    other.state.panels.push({ x: 0, y: 0, z: 0.345, width: 1, height: 2, depth: 0.015, loss: 30 })
    other.enqueue('reader', command)
    other.advance(100)
    assert.equal(hit(other).length, 0)
    assert.equal(at(other).z, 0.415)
    assert(other.events.some((e) => e.kind === 'touch'))
  }
  const full = perform('release', 0)
  full.cancel('reader')
  const { command } = strokeScene('hand', 0.7)
  assert(full.enqueue('reader', command))
  full.advance(100)
  assert.equal(full.events.find((e) => e.kind === 'fail')?.why, 'occupied')
})

test('a pause cannot repeat a committed blow and cancellation stops a planned launch', () => {
  for (const mode of ['release', 'foot', 'hand'] as const) {
    const w = perform(mode, 0.8)
    w.advance(8)
    w.cancel('reader')
    w.advance(100)
    assert.equal(transfers(w).length + hit(w).length, 0)
    assert(!w.body('reader').steady)
    const next = perform(mode, 0.8)
    next.advance(30)
    assert(next.body('reader').active?.committed)
    next.interrupt('reader', 'test')
    next.resume('reader')
    next.advance(180)
    assert.equal(transfers(next).length + hit(next).length, 1)
  }
})

test('off-centre impacts obey the effective mass, a separating pad supplies no second impulse', () => {
  function strike(y: number) {
    const item: Item = { ...stone, location: { at: { x: 0, y: 0, z: 0 } } }
    const n = { x: 0, y: 0, z: 1 },
      p = { x: 0, y, z: -stone.depth / 2 }
    const a = collide(item, p, n, n, 0.6)
    assert(a > 0)
    assert.equal(collide(item, p, n, { ...n, z: 1 - a / 0.6 }, 0.6), 0)
    return { a, spin: item.momentum!.angular.x }
  }
  const mid = strike(stone.height / 2),
    edge = strike(0)
  assert.equal(mid.spin, 0)
  assert(edge.spin < 0 && mid.a > edge.a)
})

test('the force, limb, checkpoint and physical permission are validated', () => {
  const w = perform('foot', 0.5)
  const fail = (partial: Partial<StrokeCommand>) =>
    assert(
      !w.enqueue('reader', { ...strokeScene('foot', 0.5).command, ...partial } as StrokeCommand),
    )
  for (const power of [-0.1, NaN, 1.1]) fail({ power })
  fail({ toward: {} as XYZ })
  fail({ side: 'both' as Hand })
  w.advance(7)
  const save = w.save()
  save.state.people[0].active!.stroke!.drive = -1
  assert.throws(() => new World(save), /stroke/)
  const old = new World(desktop())
  assert(!old.enqueue('reader', strokeScene('foot', 0.5).command))
  assert(!old.sequence('reader', [{ action: 'stand' }, strokeScene('foot', 0.5).command]))
})
