import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { desktop, paper } from '../src/content/reach.ts'
import { distance } from '../src/core/plan.ts'
import { inFront } from '../src/world/geometry.ts'
import type { Command } from '../src/world/types.ts'

const point: Command = {
  action: 'point',
  toward: { x: 0.5, y: 1.38, z: -4 },
  hand: 'right',
  ticks: 96,
}
test('a point indicates a fixed direction and never transfers property', () => {
  const world = new World(desktop(paper))
  world.enqueue('reader', point)
  world.advance(30)
  const p = world.body('reader')
  const tip = p.active?.indication
  assert.ok(tip)
  const shoulder = inFront(p, -0.123, 1.35, 0)
  assert.ok(distance(tip, shoulder) > 0.5 && distance(tip, shoulder) < p.reach)
  const clone = new World(world.save())
  clone.advance(90)
  world.advance(90)
  assert.deepEqual(world.save(), clone.save())
  assert.ok(!world.events.some((e) => ['touch', 'transfer', 'shift'].includes(e.kind)))
  assert.deepEqual(world.state.items, desktop(paper).items)
})

test('a raised surface constrains the pointing hand before it reaches through it', () => {
  const room = desktop(paper)
  room.tables[0].height = 1.47
  room.items = []
  const w = new World(room)
  w.enqueue('reader', point)
  w.advance(30)
  const tip = w.body('reader').active?.indication
  assert.ok(tip && tip.z > 0.133)
})

test('occupied or backwards pointing cannot raise a ghost hand', () => {
  for (const occupied of [true, false]) {
    const room = desktop(paper)
    if (occupied) room.items[0].location = { owner: 'reader', hand: 'right' }
    const w = new World(room)
    w.enqueue('reader', occupied ? point : { ...point, toward: { x: 0, y: 1.4, z: 3 } })
    w.advance(40)
    assert.deepEqual(
      w.events.filter((e) => e.kind === 'fail').map((e) => e.why),
      [occupied ? 'occupied' : 'out of reach'],
    )
    assert.equal(w.body('reader').active, null)
    assert.deepEqual(w.state.items, room.items)
  }
})
