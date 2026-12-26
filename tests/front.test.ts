import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Facing } from '../src/perception/front.ts'
import { readTape } from '../src/day/tape.ts'
import { recordRoutines } from '../src/day/capture.ts'

const sample = (x = 0, y = 1.54) => ({ point: { x, y, z: 2 }, where: 'ahead left' as const })

test('a second similar view can inform one decision without disclosing position', () => {
  const a = new Facing(),
    b = new Facing()
  assert.equal(a.observe(10, sample()), undefined)
  assert.equal(b.observe(20, sample()), undefined)
  assert.equal(a.takeCue(15), undefined)
  assert.equal(a.observe(20, sample(0.032))?.still, true)
  assert.equal(a.takeCue(19), undefined)
  assert.deepEqual(a.takeCue(42), { tick: 20, where: 'ahead left' })
  assert.equal(b.takeCue(42), undefined)
  assert.equal(a.takeCue(42), undefined)
  assert.equal(a.observe(40, sample(0.32))?.still, false)
  assert.equal(a.takeCue(131), undefined)
  a.clear()
  assert.equal(a.observe(50, sample(0.31)), undefined)
})
test('lost sight, a gap, a changed patch or repeated processing cannot confirm orientation', () => {
  for (const [tick, patch] of [
    [10, sample()],
    [33, sample()],
    [20, sample(0.5)],
    [20, sample(0, 1.24)],
    [20, undefined],
  ] as const) {
    const f = new Facing()
    f.observe(10, sample())
    assert.equal(f.observe(tick, patch), undefined)
    assert.equal(f.recent(35), undefined)
  }
})
test('a saved orientation cue must belong to the recent past of the decision', () => {
  const fixture = recordRoutines(3)
  const check = (tick: number, where = 'ahead') =>
    readTape({
      ...fixture,
      turns: [
        {
          tick: 170,
          opened: 120,
          seat: 0,
          possibleFrontalView: { tick, where },
          result: { status: 'finished' },
        },
      ],
    })
  check(30)
  check(120, 'ahead right')
  for (const tick of [-1, 0, 29, 30.5, 121, 149]) assert.throws(() => check(tick), /Invalid turn/)
  assert.throws(() => check(60, 'recognised'), /Invalid turn/)
})
