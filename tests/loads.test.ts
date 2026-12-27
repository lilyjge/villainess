import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { resting, top } from '../src/world/geometry.ts'
import { supports } from '../src/world/loads.ts'
import { World } from '../src/world/world.ts'
import {
  contactTick,
  slideTicks,
  type Item,
  type Manipulation,
  type Slide,
} from '../src/world/types.ts'

const base = {
  ...paper,
  id: 'base',
  label: 'board',
  width: 0.26,
  depth: 0.23,
  height: 0.035,
  grip: 0.05,
  kg: 0.6,
  bearingKg: 1,
}
const y = 1.06 + base.height
const corner = { x: -0.09, y, z: 0.092 }
const push: Slide = { action: 'slide', at: corner, hand: 'right', delta: { x: 0.16, z: 0 } }
function desk(upper: Omit<Item, 'location'> = stone) {
  const s = desktop(base)
  s.tables[0].width = 1.2
  s.items.push({ ...upper, location: { at: { x: 0, y, z: 0 } } })
  return s
}
const x = (w: World, i: number) => resting(w.state.items[i])!.x
const fail = (w: World) => w.events.filter((e) => e.kind === 'fail').map((e) => e.why)
const act = (w: World, ...commands: Manipulation[]) => {
  w.enqueue('reader', ...commands)
  w.advance(180 * commands.length)
}

for (const item of [paper, stone]) {
  test(
    'a flat board supports an independent ' +
      item.label +
      ' through release, sliding, removal and relifting',
    () => {
      const s = desk(item)
      s.items[1].location = { owner: 'reader', hand: 'right' }
      const w = new World(s)
      const place: Manipulation = {
        action: 'place',
        at: { x: 0, y: y + 0.0001, z: 0 },
        hand: 'right',
      }
      act(w, place, push)
      assert.deepEqual(fail(w), [])
      assert.equal(x(w, 0), 0.16)
      assert.equal(x(w, 1), 0.16)
      assert.equal(resting(w.state.items[1])!.y, y)
      const at = { ...corner, x: corner.x + 0.16 }
      act(w, { action: 'reach', hand: 'right', at })
      assert.deepEqual(fail(w), ['obstruction'])
      act(
        w,
        { action: 'reach', hand: 'right', at: { x: 0.16, y: y + item.height, z: 0 } },
        { action: 'reach', hand: 'left', at },
      )
      assert.deepEqual(
        w.state.items.map((i) => i.location),
        [
          { owner: 'reader', hand: 'left' },
          { owner: 'reader', hand: 'right' },
        ],
      )
      assert.deepEqual(
        w.events.filter((e) => e.kind === 'transfer').map((e) => e.item),
        [item.id, item.id, base.id],
      )
      assert.equal(w.events.filter((e) => e.kind === 'shift').length, 2 * slideTicks)
      assert.equal(w.events.filter((e) => e.kind === 'noise' && e.sound === 'slide').length, 1)
    },
  )
}

test('support depends on actual contact, dimensions and cumulative mass across all layers', () => {
  const s = desk({ ...paper, bearingKg: 0.25 })
  s.items.push({ ...stone, location: { at: { x: 0, y: y + paper.height, z: 0 } } })
  const order = [s.items, [...s.items].reverse()]
  for (const items of order) {
    const w = new World({ ...s, items })
    assert.equal(
      supports(w.state)?.mass.get(w.state.items.find((i) => i.id === base.id)!),
      base.kg + paper.kg + stone.kg,
    )
    act(w, push)
    assert(w.state.items.every((_, i) => x(w, i) === 0.16))
  }
  for (const bearingKg of [undefined, 0, -1, Infinity, 0.22]) {
    const bad = structuredClone(s)
    bad.items[0].bearingKg = bearingKg
    assert.throws(() => new World(bad), /item/)
  }
  s.items[2].location = { owner: 'reader', hand: 'right' }
  s.items[0].bearingKg = 0.22
  const w = new World(s)
  act(w, { action: 'place', at: { x: 0, y: y + paper.height, z: 0 }, hand: 'right' })
  assert.deepEqual(fail(w), ['no support'])
  assert.deepEqual(w.state.items[2].location, s.items[2].location)
  const overhang = desk()
  overhang.items[1].location = { at: { x: 0.1, y, z: 0 } }
  assert.throws(() => new World(overhang))
})
test('the upper layer alone can stop a moving group without separating it', () => {
  const s = desk()
  s.panels.push({ x: 0.159, y: y + 0.024, z: 0, width: 0.002, depth: 0.14, height: 0.24, loss: 1 })
  const w = new World(s)
  w.enqueue('reader', push)
  w.advance(contactTick + 10)
  const copy = new World(w.save())
  w.advance(100)
  copy.advance(100)
  assert.deepEqual(w.save(), copy.save())
  assert.deepEqual(fail(w), ['obstruction'])
  assert.ok(x(w, 0) > 0.1 && x(w, 0) < 0.114)
  assert.equal(x(w, 1), x(w, 0))
  assert.ok(top(resting(w.state.items[0])!) < s.panels[0].y)
  assert.doesNotThrow(() => new World(w.save()))
})
test('a stroke on top stops at the platform edge and leaves the lower layers alone', () => {
  const w = new World(desk())
  act(w, { ...push, at: { x: 0, y: y + stone.height, z: 0 } })
  assert.equal(x(w, 0), 0)
  assert.ok(x(w, 1) > 0.07 && x(w, 1) < 0.085)
  assert.deepEqual(fail(w), ['obstruction'])
  assert.doesNotThrow(() => new World(w.save()))
})
test('pressure reserves a connected group while another hand tries to lift the moving load', () => {
  const w = new World(desk())
  w.enqueue('reader', push)
  w.enqueue('neighbour', {
    action: 'reach',
    hand: 'right',
    at: { x: 0, y: y + stone.height, z: 0 },
  })
  w.advance(contactTick + 13)
  const where = x(w, 0)
  w.stopCurrent('reader')
  w.advance(120)
  assert.ok(where > 0 && where < 0.16)
  assert.equal(x(w, 0), where)
  assert.equal(x(w, 1), where)
  assert.deepEqual(fail(w), ['obstruction'])
  assert(!w.events.some((e) => e.kind === 'transfer'))
})
test('friction resists the combined weight and placement cannot load a moving base', () => {
  const s = desk()
  s.items[0].friction = 4
  const w = new World(s)
  act(w, push)
  assert.deepEqual(fail(w), ['blocked motion'])
  assert.equal(x(w, 0), 0)
  s.items[1].location = { owner: 'neighbour', hand: 'right' }
  const v = new World(s)
  v.enqueue('reader', push)
  v.enqueue('neighbour', { action: 'place', hand: 'right', at: { x: 0, y, z: 0 } })
  v.advance(150)
  assert.deepEqual(fail(v), ['obstruction'])
  assert.equal(x(v, 0), 0.16)
  assert.deepEqual(v.state.items[1].location, s.items[1].location)
})
