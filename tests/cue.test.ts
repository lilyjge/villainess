import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Matrix4 } from 'three'
import { fieldSize, type Field } from '../src/perception/pursuit.ts'
import { remember, recognize, validCue } from '../src/perception/cue.ts'

const { width: w, height: h } = fieldSize
const point = (x = 96, y = 64): [number, number] => [(x + 0.5) / w, 1 - (y + 0.5) / h]
function photo(x = 96, y = 64, change = ''): Field {
  const near = 0.036,
    far = 54
  const depth = new Float32Array(w * h),
    rgb = new Uint8Array(w * h * 3)
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = i - x,
        b = j - y
      const shape = Math.abs(a) <= 6 && Math.abs(b) <= 4
      const visible = change !== 'screen' && shape
      const d = change === 'screen' ? 0.54 : visible && change !== 'flat' ? 0.8 : 0.905
      const k = i + w * j
      depth[k] = (far - (near * far) / d) / (far - near)
      rgb.set(
        visible
          ? change === 'green'
            ? [80, 207, 110]
            : [190 + 2 * a, 112 + 3 * b, 72]
          : [88, 64, 157],
        3 * k,
      )
    }
  return { frame: 3, tick: 10, near, far, rgb, depth, inverse: new Matrix4() }
}
test('a learned detail follows a small displacement, without a named item or scene position', () => {
  const cue = remember(photo(), point())!
  assert.ok(validCue(cue))
  for (const [x, y] of [
    [96, 64],
    [113, 77],
    [74, 59],
    [128, 63],
  ])
    assert.deepEqual(recognize(photo(x, y), cue), point(x, y))
  assert.deepEqual(Object.keys(cue), ['u', 'v', 'metres', 'patch', 'edges'])
})
test('a foreground screen, a different colour or a flat copy can break a visual match', () => {
  const cue = remember(photo(), point())!
  for (const change of ['green', 'screen', 'flat'])
    assert.equal(recognize(photo(96, 64, change), cue), undefined, change)
  assert.equal(recognize(photo(184, 50), cue), undefined)
  assert.equal(remember(photo(), [1.1, 0]), undefined)
  assert.equal(validCue({ ...cue, patch: new Array(cue.patch.length) }), false)
  assert.equal(validCue({ ...cue, patch: [...cue.patch, 1] }), false)
})
