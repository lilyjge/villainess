import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  enclosed,
  navigationFor,
  obstructs,
  stopAngle,
  supported,
  top,
} from '../src/world/geometry.ts'
import type { Room } from '../src/world/types.ts'

const box = {
  x: 0,
  y: 0.9,
  z: 0,
  width: 0.4,
  depth: 0.2,
  height: 0.12,
  rim: 0.01,
  angle: Math.PI / 2,
}
const room: Room = { tables: [], cases: [box], panels: [], items: [] }
const small = { x: 0, y: 0.91, z: 0, width: 0.18, depth: 0.085, height: 0.05 }

test('a case supports its contents and a bridge, never a floating or intersecting load', () => {
  assert(enclosed(box, small))
  assert(supported(room, small))
  assert(!supported(room, { ...small, y: top(box) }))
  assert(!supported(room, { ...small, z: 0.09 }))
  const bridge = { ...small, y: top(box), width: 0.42 }
  assert(supported(room, bridge))
  assert(!supported({ ...room, cases: [{ ...box, angle: 0 }] }, bridge))
  assert(!enclosed(box, bridge))
  assert.equal(stopAngle(box, small), 0)
  assert.equal(stopAngle(box, { ...bridge, x: 0.53 }), 0)
  assert.equal(stopAngle(box, { ...bridge, z: 0.15 }), 0)
  assert(stopAngle(box, { ...bridge, height: 0.0001 }) > 0)
  assert(stopAngle(box, { ...bridge, z: 0.03 }) < stopAngle(box, bridge))
})

test('moving a fixture rebuilds just that room’s path graph and its height limits occlusion', () => {
  const path = navigationFor(room)
  const a = { x: 0, y: 1.2, z: -1 },
    b = { x: 0, y: 1.2, z: 1 }
  assert(!path.clearPath(a, b))
  assert(path.route(a, b)!.length > 1)
  const other = navigationFor({ ...room, cases: [{ ...box, x: 1.1 }] })
  assert(other.clearPath(a, b))
  assert(!path.clearPath(a, b))
  assert(!obstructs(a, b, box))
  assert(obstructs(a, { ...b, y: 0.79 }, box))
})
