import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Encounters } from '../src/perception/encounters.ts'
import type { Colour } from '../src/perception/appearance.ts'

const patch = (x = 0, tint: Colour = [110, 70, 75]) => ({ point: { x, y: 1.54, z: 2 }, tint })
const target = patch()
const similar = patch(1, [113, 70, 72])
const other = patch(1, [65, 78, 112])
function observe(memory: Encounters, tick: number, patches = [target]) {
  memory.see(tick - 10, patches)
  memory.see(tick, patches)
}
function learn(voice: boolean, patches = [target]) {
  const memory = new Encounters()
  observe(memory, 10, patches)
  memory.remember(10, target.point, voice)
  memory.see(250, [other])
  memory.see(420, [])
  return memory
}
test('a private association needs two looks, time away, and two current views', () => {
  const a = learn(true),
    b = new Encounters()
  a.see(850, [target])
  assert.equal(a.recall(850, target.point), undefined)
  a.see(860, [target])
  observe(b, 860)
  const recalled = a.recall(860, target.point)
  assert.deepEqual(recalled, { tick: 860, earlier: 10, voice: true })
  assert.equal(b.recall(860, target.point), undefined)
  assert.equal(a.recall(860, target.point), undefined)
  assert.equal(a.recent(1219), recalled)
  assert.equal(a.recent(1220), undefined)
})
test('ambiguous and missing evidence, elapsed memory and a rewind all break the link', () => {
  for (const m of [learn(false), learn(true)]) {
    observe(m, 900, [target, similar])
    assert.equal(m.recall(900, target.point), undefined)
    observe(m, 950, [other])
    assert.equal(m.recall(950, other.point), undefined)
    observe(m, 11500)
    assert.equal(m.recall(11500, target.point), undefined)
  }
  for (const m of [
    learn(true, [target, other]),
    learn(false, [target, similar]),
    learn(false, []),
  ]) {
    observe(m, 900)
    assert.equal(m.recall(900, target.point), undefined)
  }
  const m = learn(false)
  m.see(40, [])
  observe(m, 930)
  assert.equal(m.recall(930, target.point), undefined)
})
test('a silent greeting is not evidence of a familiar voice, and a continuous view is not a return', () => {
  const m = new Encounters()
  observe(m, 15)
  m.remember(15, target.point, false)
  for (let i = 25; i < 975; i += 10) m.see(i, [target])
  assert.equal(m.recall(965, target.point), undefined)
  m.see(990, [])
  m.see(1200, [])
  observe(m, 1300, [similar])
  // A different wearer can be mistaken for someone seen earlier.
  assert.deepEqual(m.recall(1300, similar.point), { tick: 1300, earlier: 15, voice: false })
})
