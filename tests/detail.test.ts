import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Matrix4 } from 'three'
import { flow, type Surface } from '../src/perception/flow.ts'
import type { Sight } from '../src/perception/evidence.ts'

function frame(scale: number, occlusion = false): [Sight, Surface] {
  const width = 48 * scale,
    height = 32 * scale
  const depth = new Uint8Array(width * height * 4)
  const luma = []
  const occupied = (u: number, v: number) => occlusion && u >= 0.5 && v >= 0.5
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const closer = occupied(x / width, y / height)
      depth[4 * (x + width * y)] = closer ? 120 : 190
      if (x % 8 === 0 && y % 8 === 0) luma.push(closer ? 255 : 40)
    }
  return [
    { tick: 0, frame: 1, sense: 'sight', width, height, luma, png: 'unused', moving: false },
    { tick: 0, width, height, depth, inverse: new Matrix4(), near: 0.02, far: 40 },
  ]
}

test('the change detector compares a coarse and a deliberate view on the same patch grid', () => {
  for (const [a, b] of [
    [1, 2],
    [2, 1],
  ]) {
    const [x, first] = frame(a)
    const [y, second] = frame(b)
    const [near, closer] = frame(b, true)
    assert.equal(flow(x, y, first, second), null)
    const still = flow(x, y, first, second, 0, true)!
    assert.equal(still.cluster, 0)
    assert.equal(still.raw, 0)
    const arrival = flow(x, near, first, closer, 0, true)!
    assert.equal(arrival.foreground, 0.25)
    assert.equal(arrival.raw, 0.25)
    assert.ok(arrival.cluster > 0)
    const leaving = flow(near, x, closer, first, 0, true)!
    assert.equal(leaving.revealed, 0.25)
    assert.equal(leaving.foreground, 0)
    assert.equal(flow(x, { ...y, luma: [] }, first, second, 0, true), null)
    assert.equal(flow(x, { ...y, height: 100 }, first, second, 0, true), null)
  }
})
