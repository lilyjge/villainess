import { test } from 'node:test'
import assert from 'node:assert/strict'
import { distance } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'
import { feetReady, limb } from '../src/world/footing.ts'
import { seatTicks } from '../src/world/posture.ts'

const floor = {
  people: [{ id: 'a', x: 0, z: 0, yaw: 0 }],
  floor: { left: -5, right: 5, near: 5, far: -5 },
  items: [],
  cases: [],
  tables: [],
  panels: [],
  balanced: true,
  planted: true,
}

test('audible footfalls occur at landings, with the support ankle fixed during the swing', () => {
  const w = new World(floor)
  w.enqueue(
    'a',
    { action: 'walk', to: { x: 0, z: 3 } },
    { action: 'turn', yaw: Math.PI },
    { action: 'walk', to: { x: -2, z: -2 } },
  )
  const p = w.body('a')
  let steps = 0
  for (let tick = 0; tick < 800; tick++) {
    const n = w.events.length
    const feet = structuredClone(p.feet!)
    w.step()
    const now = p.feet!
    assert.ok(distance(feet.left, now.left) === 0 || distance(feet.right, now.right) === 0)
    for (const e of w.events.slice(n)) {
      if (e.kind !== 'noise' || e.sound !== 'step') continue
      assert.equal(now.step, undefined)
      const side = now.next === 'right' ? 'left' : 'right'
      assert.ok(distance(now[side], e.at) < 1e-7)
      assert.equal(limb(p, now, side).lift, 0)
      steps++
    }
  }
  assert.ok(steps > 16 && steps < 30)
  assert.ok(feetReady(p))
  assert.equal(p.last, 'arrive')
})

test('a cancelled stride settles in place and can be restored mid-turn', () => {
  for (let tick = 1; tick < 95; tick += 3) {
    const w = new World(floor)
    w.enqueue('a', { action: 'walk', to: { x: 3, z: -2 } })
    w.advance(tick)
    w.cancel('a')
    const stop = w.body('a')
    const here = { x: stop.x, z: stop.z }
    const copy = new World(w.save())
    w.advance(150)
    copy.advance(150)
    assert.deepEqual(w.save(), copy.save())
    assert.ok(feetReady(stop), 'still stepping after cancellation at ' + tick)
    assert.equal(distance(here, stop), 0)
  }
})
test('settle on both feet before sitting and reject a corrupt contact', () => {
  const w = new World({
    ...floor,
    tables: [{ x: 0, z: -0.616, y: 0, width: 1.6, depth: 0.48, height: 0.45 }],
  })
  w.enqueue('a', { action: 'turn', yaw: 2.1 }, { action: 'sit', at: { x: 0, y: 0.45, z: -0.6 } })
  w.advance(5)
  {
    const corrupt = w.save()
    const f = corrupt.state.people[0].feet!
    f.step!.phase = 2
    assert.throws(() => new World(corrupt), /footing/)
    f.step!.phase = 0.3
    f.left.x = -50
    assert.throws(() => new World(corrupt), /footing/)
  }
  w.advance(360)
  const p = w.body('a')
  assert.equal(p.support?.descent, seatTicks)
  assert.ok(feetReady(p))
  assert.deepEqual(new World(w.save()).save(), w.save())
})
