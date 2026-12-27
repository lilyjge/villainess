import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stone } from '../src/content/reach.ts'
import { Sensors } from '../src/perception/sensors.ts'
import { World } from '../src/world/world.ts'
import { impulse } from '../src/world/rigid.ts'
import { skin } from '../src/world/surfaces.ts'
import { seatTicks } from '../src/world/posture.ts'
import type { Item } from '../src/world/types.ts'

function crossing(direction: number, screen = false) {
  const w = new World({
    dynamics: true,
    planted: true,
    momentum: true,
    lowReach: true,
    floor: { left: -4, right: 4, far: -4, near: 4 },
    tables: [],
    cases: [],
    panels: screen ? [{ x: 0, y: 0, z: -0.39, width: 3, depth: 0.03, height: 2, loss: 20 }] : [],
    people: [
      { id: 'walker', x: 0, z: 0 - 0.5 * direction, yaw: direction < 0 ? Math.PI : 0 },
      { id: 'still', x: 1.25, z: 0, yaw: 0 },
    ],
    items: [],
  })
  if (direction) w.enqueue('walker', { action: 'walk', to: { x: 0, z: direction * 3 } })
  w.advance(48)
  return w
}
function incoming(w: World, gap: number, shape?: 'cylinder', y = 1.05, x = 0) {
  const item: Item = {
    ...stone,
    ...(shape ? { shape } : {}),
    id: 'loose',
    width: 0.1,
    depth: 0.1,
    height: 0.08,
    kg: 0.1,
    friction: 0,
    restitution: 0.65,
    location: { at: { x, y, z: w.body('walker').z - gap } },
  }
  assert(impulse(item, { x: 0, y: 0, z: 0.45 }))
  w.state.items.push(item)
  return item
}

test('moving contacts use relative speed at impact across a range of substep timings', () => {
  for (const shape of [undefined, 'cylinder'] as const) {
    let error = 0,
      count = 0
    for (const direction of [-1, 0, 1]) {
      const state = crossing(direction).save()
      for (let n = 0; n < 19; n++) {
        const w = new World(structuredClone(state))
        const item = incoming(w, 0.505 + n * 0.003, shape)
        const speed = w.body('walker').velocity!.z
        assert.ok(Math.abs(speed - direction * 1.06) < 1e-6)
        w.advance(12)
        const touches = w.events.filter((e) => e.kind === 'touch')
        assert.equal(touches.length, 1)
        const [e] = touches
        assert.ok(e.kind === 'touch' && e.actor === 'walker' && e.touch.site === 'torso')
        const expected = speed - (4.5 - speed) * item.restitution!
        const diff = Math.abs(item.momentum!.velocity.z - expected)
        assert.ok(diff < 0.22, String(diff))
        error += diff
        count++
      }
    }
    assert.ok(error / count < 0.08, String(error / count))
  }
})

test('only the person in contact feels it, and a screen or near miss prevents it', () => {
  for (const { y, site, screen, x } of [
    { y: 1.05, site: 'torso' },
    { y: 1.54, site: 'head' },
    { y: 0.49, site: 'legs' },
    { y: 1.05, screen: true },
    { y: 1.05, x: 0.22 },
  ]) {
    const w = crossing(0, screen)
    incoming(w, 0.56, undefined, y, x)
    const replay = new World(JSON.parse(JSON.stringify(w.save())))
    w.advance(9)
    replay.advance(9)
    assert.deepEqual(w.save(), replay.save())
    const sample = (id: string) =>
      new Sensors(() => ({ png: 'fixture', luma: [0], width: 1, height: 1 })).sample(
        w.state,
        w.body(id),
        w.events,
      )
    const own = sample('walker').filter((s) => s.sense === 'touch')
    assert.deepEqual(
      sample('still').filter((s) => s.sense === 'touch'),
      [],
    )
    assert.equal(own.length, site ? 1 : 0)
    if (site) {
      assert.equal(own[0].site, site)
      assert.deepEqual(Object.keys(own[0]).sort(), [
        'direction',
        'sense',
        'site',
        'strength',
        'tick',
      ])
    }
    if (screen) assert.ok(w.state.items[0].momentum!.velocity.z < 0)
  }
})

test('sitting lowers the body over the seat, leaving planted feet where they were', () => {
  const p = crossing(0).body('walker')
  const standing = skin(p, 0)
  let prior = standing
  for (let t = 0; t <= seatTicks; t++) {
    p.support = { surface: 0, height: 0.44, descent: t }
    const poses = skin(p, t)
    poses.forEach(({ site, at, q }, i) => {
      assert.equal(site, prior[i].site)
      if (site === 'feet') assert.deepEqual(at, standing[i].at)
      const b = prior[i].at
      assert.ok(Math.hypot(at.x - b.x, at.y - b.y, at.z - b.z) < 0.03)
      assert.ok(Math.abs(Math.hypot(q.x, q.y, q.z, q.w) - 1) < 1e-6)
    })
    prior = poses
  }
  assert.ok(prior[0].at.y < standing[0].at.y - 0.4 && prior[0].at.z < standing[0].at.z - 0.5)
})

test('a step can nudge a placed object or rest on top without forcing it through the floor', () => {
  let nudges = 0,
    supports = 0
  for (const height of [0.039, 0.075])
    for (const z of [0.41, 0.53, 0.67, 0.87, 1.106]) {
      const w = crossing(0)
      const p = w.body('walker')
      w.state.items.push({
        ...stone,
        width: 0.07,
        depth: 0.07,
        height,
        kg: 0.1,
        location: { at: { x: -0.05, y: 0, z } },
      })
      w.enqueue(p.id, { action: 'walk', to: { x: 0, z: 1.5 } })
      let rose = false,
        copy: World | undefined
      for (let k = 0; k < 160; k++) {
        w.step()
        copy?.step()
        const i = w.state.items[0]
        assert('at' in i.location && i.location.at.y >= -0.001)
        if (i.momentum) {
          const v = i.momentum.velocity
          // The low face catches the descending sole. A taller block
          // can be deflected by the side of the swinging foot.
          assert(Math.hypot(v.x, v.y, v.z) < (height < 0.04 ? 0.5 : 2.8))
        }
        if (p.feet?.support && !rose) {
          copy = new World(w.save())
          rose = true
        }
      }
      if (copy) {
        supports++
        assert.deepEqual(copy.save(), w.save())
      }
      if (w.state.items[0].momentum) nudges++
    }
  assert.ok(nudges >= 2 && supports >= 2)
})
