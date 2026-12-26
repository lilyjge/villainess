import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Grounding, under } from '../src/art/grounding.ts'
import { World } from '../src/world/world.ts'
import type { Item } from '../src/world/types.ts'

const load: Item = {
  id: 'loose',
  label: 'small sample',
  kg: 0.15,
  color: 0x854323,
  width: 0.24,
  depth: 0.033,
  height: 0.052,
  grip: 0.037,
  location: { at: { x: 0, y: 0, z: 0 } },
}
const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is far from ${b}`)

test('the near shadow rotates with the long axis and fades towards a lifted end', () => {
  const s = under(load)
  near(s.length, load.width)
  near(s.width, load.depth)
  const a = Math.PI / 4
  const yaw = under({ ...load, rotation: { x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) } })
  near(yaw.dz, -1)
  near(yaw.width, load.depth)
  near(yaw.length, s.length)
  const tip = under({ ...load, rotation: { x: 0, y: 0, z: Math.sin(a / 2), w: Math.cos(a / 2) } })
  near(tip.rise, load.width * Math.sin(a))
  near(tip.length, Math.cos(a) * (load.width + load.height))
  const cylinder = under({
    ...load,
    shape: 'cylinder',
    width: 0.04,
    depth: 0.04,
    height: 0.21,
    rotation: { x: Math.sin(a), y: 0, z: 0, w: Math.cos(a) },
  })
  near(cylinder.width, 0.04)
  near(cylinder.length, 0.21)
  near(cylinder.rise, 0)
})

test('only nearby ground and tabletops receive the patch, clipped at the edge', () => {
  const s = new World({
    floor: { left: -3, right: 3, near: 3, far: -3 },
    people: [{ id: 'one', x: 1.62, z: 1.1, yaw: 0 }],
    tables: [{ x: 0, y: 0, z: 0, width: 1.1, depth: 0.5, height: 0.8 }],
    cases: [],
    panels: [],
    items: [],
  }).state
  const g = new Grounding(3)
  const geometry = g.mesh.geometry
  const show = (x: number, y: number) => {
    g.begin()
    g.load(s, load, { x, y, z: 0 })
    g.finish()
    return geometry.instanceCount
  }
  assert.equal(show(0.43, 0.8), 1)
  near(geometry.getAttribute('base').getY(0), 0.8)
  near(geometry.getAttribute('support').getZ(0), 0.55)
  near(geometry.getAttribute('support').getW(0), 0.25)
  assert.equal(show(0.43, 1.2), 0)
  assert.equal(show(1.1, 0.8), 0)
  assert.equal(show(1.1, 0.1), 1)
  near(geometry.getAttribute('base').getY(0), 0)
  near(geometry.getAttribute('shape').getZ(0), 0.1)
  g.dispose()
})
