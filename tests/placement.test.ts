import assert from 'node:assert/strict'
import { test } from 'node:test'
import { placement } from '../scripts/body-placement.mjs'

// This fixture isolates the score from the walk, operator and browser. It
// is a trace of measurements, not an input to the motion controller.
function example(options: { gap?: boolean; split?: boolean; off?: boolean; down?: boolean } = {}) {
  const at = [0, 1.04, 0]
  const touch = (b: number) => ({
    a: 1,
    b,
    force: 2,
    vector: [0, options.down ? 2 : -2, 0],
    point: [options.off ? 1 : 0.15, 1, 0],
  })
  const w = {
    body: () => 1,
    fixture: {
      objects: [{ at: [...at] }],
      tables: [{ x: 0, y: 0, z: 0, height: 1, width: 0.6, depth: 0.6 }],
    },
    model: { geom_bodyid: [0, 1, 2, 3] },
    names: ['world', 'loose0', 'p0_ThumbTip_R', options.split ? 'p0_Index_L' : 'p0_Index_R'],
    contacts: [] as ReturnType<typeof touch>[],
    tick: 20,
    at: () => [...at],
  }
  const m = placement(w, 80)
  while (w.tick < 109) {
    w.tick++
    const free = w.tick >= 80
    at[0] = 0.15
    at[1] = free ? 1.04 : 1.19
    const gap = options.gap && w.tick >= 58 && w.tick < 66
    w.contacts = free ? [touch(0)] : gap ? [] : [touch(2), touch(3)]
    m.sample()
  }
  return { w, m }
}

test('continuous placement scoring includes an eight-tick loss during the next decision', () => {
  const { w, m } = example()
  assert.equal(m.result().scored, 89)
  assert.equal(m.result().transfer, true)
  const gap = example({ gap: true }).m.result()
  assert.equal(gap.held, true)
  assert.equal(gap.lostTick, 61)
  assert.equal(gap.transfer, false)
  w.tick += 2
  assert.throws(() => m.sample(), /Skipped/)
})

test('a transfer needs same-hand opposition and upward support inside the desk footprint', () => {
  assert.equal(example({ split: true }).m.result().held, false)
  assert.equal(example({ off: true }).m.result().transfer, false)
  assert.equal(example({ down: true }).m.result().transfer, false)
})
