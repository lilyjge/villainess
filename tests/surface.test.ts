import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clearPoint, type Picture } from '../src/operation/surface.ts'

function image(rgb: number[], width = 200, height = 125) {
  const p = { rgba: new Uint8ClampedArray(width * height * 4), width, height }
  strip(p, 0, width, rgb)
  return p
}
function strip(p: Picture, start: number, end: number, rgb: number[]) {
  for (let y = 0; y < p.height; y++)
    for (let x = start; x < end; x++) p.rgba.set([...rgb, 255], 4 * (y * p.width + x))
}

test('the landing pixel stays on a visible patch under shade and moves around a new obstruction', () => {
  for (const rgb of [
    [150, 60, 24],
    [24, 100, 180],
  ]) {
    const first = image(rgb),
      last = image(rgb.map((n) => n / 2))
    assert.deepEqual(clearPoint(first, last, [0.5, 0.88]), [0.5, 0.88])
    strip(last, 85, 121, [212, 202, 200])
    const left = clearPoint(first, last, [0.5, 0.88])!
    assert(left[0] < 0.4 && left[0] > 0.3 && left[1] === 0.88)
    const right = clearPoint(first, last, [0.56, 0.88])!
    assert(right[0] > 0.63 && right[0] < 0.7 && right[1] === 0.88)
  }
})

test('a lone gap in an obstruction or a missing reference cannot authorize a placement', () => {
  const first = image([34, 160, 60]),
    last = image([110, 80, 180])
  strip(last, 99, 102, [34, 160, 60])
  assert.equal(clearPoint(first, last, [0.5, 0.88]), undefined)
  assert.equal(clearPoint(first, image([34, 160, 60], 210), [0.5, 0.88]), undefined)
  assert.equal(clearPoint(image([0, 0, 0]), last, [0.5, 0.88]), undefined)
  assert.equal(clearPoint(first, last, [0.5, 1]), undefined)
})
