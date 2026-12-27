import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { carriedBox, handMass, held, resting } from '../src/world/geometry.ts'
import { World } from '../src/world/world.ts'
import { contactTick, type Hand, type Item, type XYZ } from '../src/world/types.ts'
import { supports } from '../src/world/loads.ts'
import setting from './fixtures/carry.json' with { type: 'json' }

const board = {
  ...paper,
  id: 'platform',
  label: 'board',
  width: 0.26,
  depth: 0.23,
  height: 0.035,
  grip: 0.05,
  kg: 0.6,
  bearingKg: 1,
}
const grip: XYZ = { x: 0.09, y: 1.095, z: 0.092 }
const start = { x: 0, y: 1.06, z: 0 }
const bring: XYZ = { x: 0.09, y: 1.265, z: 0.092 }
const lower: XYZ = { x: -0.09, y: 1.265, z: -0.092 }
function desk(load: Omit<Item, 'location'> = stone) {
  const s = desktop(board)
  s.carryLoads = true
  s.interoception = true
  s.timedOffers = true
  s.items.push({ ...load, location: { at: { x: 0, y: grip.y, z: 0 } } })
  return s
}
const fails = (w: World) => w.events.filter((e) => e.kind === 'fail').map((e) => e.why)
function lift(w: World, hand: Hand = 'right', ticks = 155) {
  const at = hand === 'right' ? grip : { ...grip, x: -grip.x }
  w.enqueue('reader', { action: 'reach', at, hand })
  w.advance(ticks)
}
const by = (w: World, id: string) => w.state.items.find((i) => i.id === id)!
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, a + ' vs ' + b)
function together(w: World, id: string = stone.id) {
  const b = carriedBox(w.state, by(w, board.id))!,
    c = carriedBox(w.state, by(w, id))!
  assert.ok(b && c)
  near(c.x, b.x)
  near(c.z, b.z)
  near(c.y, b.y + b.height)
  return b
}
for (const hand of ['left', 'right'] as const)
  for (const upper of [paper, stone]) {
    test(
      hand +
        ' hand grasps one board, carries ' +
        upper.label +
        ' and deposits it without an extra grip',
      () => {
        const s = desk(upper)
        s.people[0].lift = 1.21
        if (hand === 'left') s.items.reverse()
        const w = new World(s)
        const p = w.body('reader')
        lift(w, hand, contactTick - 1)
        assert.equal(p.steady, undefined)
        assert.deepEqual(w.state.items, s.items)
        w.step()
        assert.equal(held(w.state, p, hand)?.id, board.id)
        near(together(w, upper.id).y, start.y)
        near(handMass(w.state, p, hand), board.kg + upper.kg)
        const before = new World(w.save())
        for (const sim of [w, before]) {
          sim.advance(96)
          const x = hand === 'left' ? -0.095 : 0.095
          sim.enqueue('reader', { action: 'place', hand, at: { ...start, x } })
          sim.advance(180)
          assert.deepEqual(fails(sim), [])
          assert.equal(sim.body('reader').steady, undefined)
          near(handMass(sim.state, sim.body('reader'), hand), 0)
          near(resting(by(sim, board.id))!.x, x)
          near(resting(by(sim, upper.id))!.x, x)
          near(supports(sim.state)!.mass.get(by(sim, board.id))!, board.kg + upper.kg)
          assert.equal(
            sim.events.filter((e) => e.kind === 'transfer' && e.via === board.id).length,
            2,
          )
          assert.equal(sim.events.filter((e) => e.kind === 'transfer' && !e.via).length, 2)
          assert.equal(
            sim.events.filter((e) => e.kind === 'touch' && e.touch.direction === 'down').length,
            1,
          )
        }
        assert.deepEqual(w.save(), before.save())
      },
    )
  }
test('all supported mass loads the arm, including siblings and a third layer', () => {
  const s = desk({ ...paper, bearingKg: 0.36 })
  s.items.push({ ...stone, location: { at: { x: 0, y: grip.y + paper.height, z: 0 } } })
  s.items.push({
    ...stone,
    kg: 0.02,
    id: 'small',
    width: 0.021,
    depth: 0.025,
    location: { at: { x: 0.109, y: grip.y, z: -0.03 } },
  })
  const kg = board.kg + stone.kg + paper.kg + 0.02
  for (const tooHeavy of [true, false]) {
    const setup = structuredClone(s)
    setup.people[0].lift = kg + (tooHeavy ? -0.01 : 0.01)
    setup.items.reverse()
    const w = new World(setup)
    lift(w)
    const p = w.body('reader')
    if (tooHeavy) {
      assert.deepEqual(fails(w), ['grip'])
      assert.deepEqual(w.state.items, setup.items)
      continue
    }
    assert.deepEqual(fails(w), [])
    near(handMass(w.state, p, 'right'), kg)
    together(w, paper.id)
    assert.ok(p.work!.right > 0.03)
    assert.doesNotThrow(() => new World(w.save()))
  }
})
test('a cancellation after contact retains the whole assembly and its achieved pose', () => {
  for (const offset of [-1, 0, 6, 29]) {
    const w = new World(desk())
    lift(w, 'right', contactTick + offset)
    const pose = structuredClone(w.body('reader').steady)
    w.cancel('reader')
    assert.deepEqual(w.body('reader').steady, pose)
    const copy = new World(w.save())
    w.advance(180)
    copy.advance(180)
    assert.deepEqual(w.save(), copy.save())
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, offset < 0 ? 0 : 2)
    if (offset >= 0) together(w)
  }
})
test('only the cargo hits a high obstruction on the way up', () => {
  const s = desk()
  s.panels.push({ x: 0, z: 0, y: 1.202, width: 0.45, depth: 0.23, height: 0.04, loss: 1 })
  const w = new World(s)
  lift(w)
  assert.deepEqual(fails(w), ['blocked motion'])
  const b = together(w)
  const cap = carriedBox(w.state, by(w, stone.id))!
  assert.ok(b.y > 1.06 && b.y + b.height < 1.2)
  assert.ok(cap.y + cap.height <= 1.202001 && cap.y + cap.height > 1.19)
  assert.doesNotThrow(() => new World(w.save()))
})
function offer(w: World) {
  lift(w)
  w.enqueue('reader', { action: 'offer', hand: 'right', at: bring, holdTicks: 310 })
  w.advance(115)
  assert.deepEqual(fails(w), [])
  const b = together(w)
  near(b.x, 0)
  near(b.z, 0)
  near(b.y, bring.y - board.height)
}
test('a recipient can accept the support from another edge or take only its upper load', () => {
  for (const all of [true, false]) {
    const w = new World(desk())
    offer(w)
    const at = all ? lower : { x: 0, y: bring.y + stone.height, z: -0.02 }
    w.enqueue('neighbour', { action: 'accept', at, hand: 'right' })
    w.advance(contactTick - 1)
    const prior = together(w)
    w.step()
    assert.deepEqual(fails(w), [])
    assert.equal(w.body('reader').steady, undefined)
    assert.equal(held(w.state, w.body('neighbour'), 'right')?.id, all ? board.id : stone.id)
    assert.equal(held(w.state, w.body('reader'), 'right')?.id, all ? undefined : board.id)
    if (all) {
      const after = together(w)
      near(prior.x, after.x)
      near(prior.y, after.y)
      near(prior.z, after.z)
    }
    const copy = new World(w.save())
    copy.advance(240)
    w.advance(240)
    assert.deepEqual(w.save(), copy.save())
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, all ? 4 : 3)
  }
})
test('overload or lack of acceptance leaves the complete offered load with the giver', () => {
  const s = desk()
  s.people[1].lift = 0.65
  const w = new World(s)
  offer(w)
  w.enqueue('neighbour', { action: 'accept', hand: 'right', at: lower })
  w.advance(420)
  assert.deepEqual(fails(w), ['grip'])
  together(w)
  near(handMass(w.state, w.body('reader'), 'right'), 0.81)
  near(handMass(w.state, w.body('neighbour'), 'right'), 0)
})
test('a corrupted offset, duplicate direct grip or missing base cannot be restored', () => {
  const w = new World(desk())
  lift(w)
  for (const flaw of [
    'overlap',
    'overhang',
    'mass',
    'duplicate',
    'offset',
    'orphan',
    'missing hand',
    'remote',
  ]) {
    const save = w.save()
    const [root, child] = save.state.items
    const loc = child.location
    if (!('owner' in loc)) throw Error('missing carried layer')
    if (flaw === 'overlap') loc.loadOffset!.y -= 0.01
    if (flaw === 'overhang') loc.loadOffset!.x += 0.21
    if (flaw === 'mass') root.bearingKg = 0.1
    if (flaw === 'duplicate') delete loc.loadOffset
    if (flaw === 'offset') loc.loadOffset!.z = NaN
    if (flaw === 'orphan') save.state.items.shift()
    if (flaw === 'missing hand') delete save.state.people[0].steady
    if (flaw === 'remote') save.state.people[0].steady!.right!.z = 4
    assert.throws(() => new World(save), /item/)
  }
})

test('a listener can pause and look with a supported load still pressed against a shelf', () => {
  const s = desk()
  s.panels.push({ x: 0, z: 0, y: 1.202, width: 0.45, depth: 0.23, height: 0.04, loss: 1 })
  const w = new World(s)
  lift(w)
  const before = together(w)
  w.enqueue('reader', { action: 'wait', ticks: 40 })
  w.advance(65)
  w.enqueue('reader', { action: 'look', gaze: { yaw: 0.2, pitch: 0.3 } })
  w.advance(40)
  assert.deepEqual(fails(w), ['blocked motion'])
  assert.deepEqual(together(w), before)
  assert.equal(w.events.filter((e) => e.kind === 'finish').length, 2)
})

test('a covered region on an offered support is not a second way to take its load', () => {
  const w = new World(desk())
  offer(w)
  w.enqueue('neighbour', { action: 'accept', at: { x: 0, y: bring.y, z: 0 }, hand: 'right' })
  w.advance(200)
  assert.deepEqual(fails(w), ['obstruction'])
  together(w)
  assert.equal(handMass(w.state, w.body('neighbour'), 'right'), 0)
})

test('a failed place on a weaker support leaves each piece in its previous hand', () => {
  const s = desk()
  s.tables[0].width = 1.25
  s.items.push({
    ...board,
    id: 'lower',
    width: 0.285,
    depth: 0.25,
    bearingKg: 0.71,
    height: 0.008,
    location: { at: { ...start, x: 0.31 } },
  })
  const w = new World(s)
  lift(w)
  w.enqueue('reader', {
    action: 'place',
    hand: 'right',
    at: { ...start, x: 0.31, y: start.y + 0.008 },
  })
  w.advance(210)
  assert.deepEqual(fails(w), ['no support'])
  together(w)
  near(handMass(w.state, w.body('reader'), 'right'), 0.81)
  assert.deepEqual(resting(by(w, 'lower'))!.x, 0.31)
})

function transport() {
  const setup = {
    ...structuredClone(setting.room),
    people: structuredClone(setting.stations),
    carryLoads: true,
    lowReach: true,
    interoception: true,
    balanced: true,
    planted: true,
  }
  const w = new World(setup)
  w.enqueue('a', { action: 'reach', hand: 'right', at: { x: 0.087, y: 1.05, z: 0.156 } })
  w.advance(180)
  assert.deepEqual(fails(w), [])
  return w
}

test('turn and walk around furniture with a loaded surface, then leave it on a second table', () => {
  const w = transport()
  const p = w.body('a')
  const { x, z, yaw, pitch } = setting.places.Back
  w.enqueue('a', { action: 'walk', to: { x, z }, facing: yaw, pitch })
  const initial = p.work!.right
  for (let i = 0; i < 320; i++) {
    w.step()
    const base = carriedBox(w.state, by(w, 'board'))!
    const child = carriedBox(w.state, by(w, 'sample'))!
    near(base.x, child.x)
    near(base.z, child.z)
    near(base.y + base.height, child.y)
    assert.ok(Math.hypot(base.x - p.x, base.z - p.z) < 0.58)
    if (i % 9 === 0) assert.doesNotThrow(() => new World({ state: w.state, events: [] }))
  }
  assert.ok(p.work!.right > initial && p.work!.left === 0)
  near(p.x, x)
  near(p.z, z)
  w.enqueue('a', { action: 'place', hand: 'right', at: { x: -2, y: 1.015, z: -1.405 } })
  w.advance(180)
  assert.deepEqual(fails(w), [])
  assert.deepEqual(by(w, 'sample').location, { at: { x: -2, y: 1.05, z: -1.405 } })
  assert.deepEqual(by(w, 'board').location, { at: { x: -2, y: 1.015, z: -1.405 } })
})

test('an obstacle to the turning load constrains the feet without losing the grasp', () => {
  const w = transport()
  const p = w.body('a')
  const original = structuredClone(p.steady!.right!)
  const q = {
    x: 0.235,
    z: 0.507,
    y: 1.265,
    width: 0.05,
    depth: 0.037,
    height: 0.03,
    loss: 1,
    open: false,
  }
  w.state.panels.push(q)
  w.enqueue('a', { action: 'turn', yaw: Math.PI / 2 })
  w.advance(180)
  assert.deepEqual(fails(w), ['blocked motion'])
  assert.ok(p.yaw > Math.PI / 2)
  assert.ok(p.steady?.right)
  near(handMass(w.state, p, 'right'), 0.81)
  assert.doesNotThrow(() => new World(w.save()))
  assert.ok(Math.hypot(p.steady.right.x - original.x, p.steady.right.z - original.z) < 0.5)
})
