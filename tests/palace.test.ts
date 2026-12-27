import { test } from 'node:test'
import assert from 'node:assert/strict'
import { palace } from '../src/content/palace.ts'
import { controls } from '../src/perception/actions.ts'
import { Projections } from '../src/perception/projection.ts'
import { begin } from '../src/review.ts'
import { World } from '../src/world/world.ts'
import { distance } from '../src/core/plan.ts'

test('a loose load lands on the gallery desk without a script and replays from midair', () => {
  const world = new World(palace())
  world.advance(9)
  const copy = new World(JSON.parse(JSON.stringify(world.save())))
  for (const w of [world, copy]) {
    w.advance(81)
    const load = w.state.items.find((i) => i.id === 'sample')!
    assert('at' in load.location)
    assert.equal(load.location.at.y, w.state.tables[0].height)
    assert(w.events.some((e) => e.kind === 'impact' && e.item === load.id))
    assert(!w.state.people[0].active)
  }
  assert.deepEqual(world.save(), copy.save())
})

test('the west rooms and north hall can be reached without a route controller', () => {
  const w = new World(palace())
  const [p] = w.state.people
  for (const to of [
    { x: -4.6, z: 4.35 },
    { x: -4.45, z: -2.5 },
    { x: 0, z: -18.58 },
  ]) {
    assert(w.enqueue(p.id, { action: 'walk', to }))
    for (let i = 0; i < 2000 && (p.active || p.queue.length); i++) w.step()
    assert(distance(p, to) < 0.01, JSON.stringify({ to, x: p.x, z: p.z }))
  }
})

test('the private controls never return the simulator’s resolved target', () => {
  const run = begin(
    { title: 'Private aim', setup: palace() },
    () => ({ width: 1, height: 1, luma: [12], png: 'data:image/png;base64,AA==' }),
    () => {},
  )
  const depth = new Projections()
  const actor = controls(run, depth, 'resident')
  assert(!('plan' in actor))
  depth.at = () => assert.fail('an unobserved frame reached the projection')
  assert.equal(
    actor.attempt({
      action: 'strike',
      limb: 'hand',
      side: 'left',
      power: 0.5,
      frame: 90,
      uv: [0.5, 0.5],
    }),
    false,
  )
})
