import assert from 'node:assert/strict'
import { test } from 'node:test'
import { World } from '../src/world/world.ts'
import type { Panel, Spawn, XYZ, Command } from '../src/world/types.ts'
import { contactTick } from '../src/world/types.ts'
import { blocksStep } from '../src/world/geometry.ts'
import { hear } from '../src/world/acoustics.ts'

const leaf: Panel = {
  x: 0,
  y: 0,
  z: 0,
  width: 0.9,
  depth: 0.06,
  height: 2.6,
  loss: 48,
  rail: { closed: 0, opened: 0.8 },
}
const operator: Spawn = { id: 'walker', x: 0.24, z: 0.46, yaw: Math.PI }
const center: XYZ = { x: -0.04, y: 1.22, z: 0.03 }
const move = (at: XYZ, action: 'open' | 'close' = 'open'): Command => ({
  at,
  hand: 'right',
  action,
})
function room(d: Panel = leaf, p: Spawn = operator, others: Spawn[] = []) {
  return new World({
    floor: { left: -4, right: 4, far: -4, near: 4 },
    tables: [],
    cases: [],
    panels: [d],
    items: [],
    people: [p, ...others],
  })
}
const opened = { ...center, x: 0.76 }
function progress(w: World) {
  return w.state.panels[0].x
}
function sound(w: World) {
  const e = {
    actor: 'far',
    tick: w.state.tick,
    kind: 'voice' as const,
    voice: { volume: 'normal' as const, text: 'Ready.' },
    at: { x: -0.4, y: 1.53, z: -1 },
  }
  return hear(w.state, w.body('walker'), e)?.words
}
test('a visible panel remains solid while open and can be pulled back from its new location', () => {
  const w = room()
  const p = w.body('walker')
  const door = w.state.panels[0]
  const blocked = () => blocksStep(w.state, p, { x: -2.15, z: -0.46 })
  assert.equal(sound(w), undefined)
  assert.equal(blocked(), true)
  w.enqueue(p.id, move(center))
  w.advance(contactTick + 30)
  assert.equal(progress(w), 0.4)
  assert.equal(w.events.filter((e) => e.kind === 'door').length, 0)
  const clone = new World(w.save())
  w.advance(105)
  clone.advance(105)
  assert.deepEqual(w.save(), clone.save())
  assert.equal(door.x, 0.8)
  assert.equal(sound(w), 'Ready.')
  assert.equal(blocked(), false)
  assert.equal(blocksStep(w.state, p, { x: 1.28, z: -0.46 }), true)
  w.enqueue(p.id, move(opened, 'close'))
  w.advance(190)
  assert.equal(door.x, 0)
  assert.equal(blocked(), true)
  assert.equal(sound(w), undefined)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'door').map((e) => e.open),
    [true, false],
  )
  assert.equal(w.events.filter((e) => e.kind === 'panel').length, 120)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'fail'),
    [],
  )
})
test('stopping partway retains the position and resuming uses the same contact patch', () => {
  const w = room()
  w.enqueue(operator.id, move(center))
  w.advance(contactTick + 20)
  const x = progress(w)
  assert.ok(x > 0 && x < 0.4)
  w.interrupt(operator.id, 'rest')
  w.advance(90)
  assert.equal(progress(w), x)
  w.resume(operator.id)
  w.advance(200)
  assert.equal(progress(w), 0.8)
  assert.equal(w.events.filter((e) => e.kind === 'door').length, 1)
  w.enqueue(operator.id, move(center, 'close'))
  w.advance(200)
  assert.equal(progress(w), 0.8)
  assert.ok(w.events.some((e) => e.kind === 'fail' && e.why === 'miss'))
})
test('body, fixture, arm length or another hand can stop the panel without undoing a stroke', () => {
  for (const why of ['person', 'table', 'reach', 'busy']) {
    const extra =
      why === 'person'
        ? [{ id: 'crossing', x: 0.99, z: 0, yaw: 0 }]
        : why === 'busy'
          ? [{ id: 'other', x: 0, z: -0.48, yaw: 0 }]
          : []
    const w = room(leaf, operator, extra)
    if (why === 'reach') w.state.panels[0].rail!.opened = 1.8
    if (why === 'table')
      w.state.tables.push({ x: 0.78, y: 0, z: -0.05, height: 0.9, width: 0.13, depth: 0.2 })
    w.enqueue(operator.id, move(center))
    if (why === 'busy') w.enqueue('other', move({ ...center, z: -0.03 }))
    w.advance(300)
    const fails = w.events.filter((e) => e.kind === 'fail')
    assert.equal(fails.length, 1, why)
    assert.equal(fails[0].why, why === 'reach' ? 'out of reach' : 'obstruction')
    if (why === 'busy') assert.equal(progress(w), 0.8)
    else {
      assert.ok(progress(w) > 0)
      assert.ok(progress(w) < w.state.panels[0].rail!.opened)
      assert.equal(w.events.filter((e) => e.kind === 'door').length, 0)
    }
  }
})
test('the same rule works along Z and rejects a malformed rail before running', () => {
  const d = { ...leaf, width: leaf.depth, depth: leaf.width }
  const w = room(d, { ...operator, x: -0.46, z: 0.24, yaw: Math.PI / 2 })
  w.enqueue(operator.id, move({ x: -0.03, y: center.y, z: -0.04 }))
  w.advance(220)
  assert.equal(w.state.panels[0].z, 0.8)
  for (const bad of [
    { ...leaf, open: true },
    { ...leaf, x: -0.1 },
    { ...leaf, rail: { opened: 0, closed: 0 } },
    { ...leaf, rail: { opened: NaN, closed: 0 } },
  ])
    assert.throws(() => room(bad))
})
