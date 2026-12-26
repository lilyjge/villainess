import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { cast, court, palacePlaces } from '../src/day/room.ts'
import { distance } from '../src/core/plan.ts'
import { railAxis, obstacleAtStep } from '../src/world/geometry.ts'
import type { Setup } from '../src/world/types.ts'

test('after contact the walker uses the open half and stops when both leaves are closed', () => {
  const { setup } = court([cast[0]], true, true, true, true, true)
  const outside = Object.keys(palacePlaces).filter((n) => palacePlaces[n].x > -2.2)
  let reached = 0,
    stopped = 0,
    adjusted = 0
  for (const [r, room] of ['Reception room', 'Chamber'].entries()) {
    for (const mode of [1, 2, 3]) {
      const panels = structuredClone(setup.panels)
      const pair = panels.filter((p) => p.rail?.pull).slice(2 * r, 2 * r + 2)
      pair.forEach((p, i) => {
        if (mode & (1 << i)) p[railAxis(p)] = p.rail!.closed
      })
      for (const site of outside)
        for (const [a, b] of [
          [site, room],
          [room, site],
        ]) {
          const w = new World({
            ...setup,
            panels,
            contactRoutes: true,
            passing: 'yield',
            people: [{ id: 'a', ...palacePlaces[a] }],
          })
          const p = w.body('a'),
            goal = palacePlaces[b]
          w.enqueue(p.id, { action: 'walk', to: goal, allowNear: true, facing: goal.yaw })
          let rerouted = false
          for (let i = 0; i < 2700; i++) {
            const from = { x: p.x, z: p.z }
            w.step()
            assert.equal(obstacleAtStep(w.state, from, p), undefined)
            if (p.active?.encounters) {
              rerouted = true
              assert.ok(w.events.some((e) => e.kind === 'touch' && e.actor === p.id))
            }
            if (!p.queue.length && !p.active) break
          }
          if (mode === 3) {
            assert.ok(distance(p, goal) > 1)
            assert.ok(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
            stopped++
          } else {
            assert.ok(distance(p, goal) < 0.002, a + ' → ' + b)
            if (rerouted) adjusted++
            reached++
          }
        }
    }
  }
  assert.deepEqual([reached, stopped], [64, 32])
  assert.ok(adjusted >= 33)
})
function room(): Setup {
  return {
    floor: { left: -3, right: 3, far: -4, near: 4 },
    panels: [],
    tables: [],
    cases: [],
    people: [{ id: 'a', x: 0, z: -2, yaw: 0 }],
    items: [],
    passing: 'yield',
    contactRoutes: true,
    lowReach: true,
  }
}
const to = { x: 0, z: 2 }
test('a floor object also changes the route, with the contact estimated only for this walk', () => {
  const setup = room()
  setup.items.push({
    id: 'load',
    label: 'sample',
    location: { at: { x: 0, y: 0, z: 0 } },
    width: 0.23,
    depth: 0.12,
    height: 0.09,
    kg: 0.2,
    grip: 0.055,
    color: 2,
  })
  const w = new World(setup)
  const p = w.body('a')
  w.enqueue('a', { action: 'walk', to })
  for (let i = 0; i < 160 && !p.active?.encounters; i++) w.step()
  assert.equal(p.active?.encounters?.length, 1)
  const copy = new World(w.save())
  w.advance(350)
  copy.advance(350)
  assert.deepEqual(w.save(), copy.save())
  assert.equal(p.last, 'arrive')
  assert.ok(distance(p, to) < 0.001)
  assert.equal(p.active, null)
  assert.deepEqual(w.state.items, setup.items)
  const trail = new World(setup)
  trail.enqueue('a', { action: 'walk', to, trail: [{ x: 0, z: 1 }] })
  trail.advance(350)
  assert.ok(trail.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
})
test('the unseen state of a second barrier never enters the first contact estimate', () => {
  function start(open: boolean) {
    const setup = room()
    const panel = { x: 0, z: 0, y: 0, width: 1.1, depth: 0.1, height: 2.4, loss: 30, open: false }
    setup.panels.push(panel, { ...panel, z: 0.82, width: 6, open })
    const w = new World(setup)
    w.enqueue('a', { action: 'walk', to })
    return w
  }
  const a = start(true),
    b = start(false)
  for (let i = 0; i < 170; i++) {
    a.step()
    b.step()
    assert.deepEqual(a.body('a'), b.body('a'))
  }
  assert.ok(a.body('a').active?.encounters?.length)
  assert.deepEqual(a.events, b.events)
  const bad = a.save()
  bad.state.people[0].active!.encounters![0].far = NaN
  assert.throws(() => new World(bad), /contact regions/)
  a.advance(420)
  b.advance(420)
  assert.equal(a.body('a').last, 'arrive')
  assert.ok(b.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
})
