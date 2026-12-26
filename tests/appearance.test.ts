import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Appearances, type Colour } from '../src/perception/appearance.ts'
import { Projections } from '../src/perception/projection.ts'

const blue: Colour = [56, 105, 94]
const similar: Colour = [53, 101, 101]
const red: Colour = [112, 63, 80]

function scene(
  past: Colour[] = [blue],
  present: Colour[] = [similar],
  middle: Colour[] = [red],
  options: { now?: number; old?: number; recent?: number; skip?: number } = {},
) {
  const { now = 960, old = 180, recent = 900, skip } = options
  const eye = new Appearances()
  for (let t = 0; t <= now; t += 10) {
    if (skip !== undefined && t >= 500 && t <= skip) continue
    eye.add(t / 10 + 1, t, t <= old ? past : t >= recent ? present : middle)
  }
  return eye
}

test('a similar colour after a break points only at time-spaced private pictures', () => {
  const a = scene()
  const b = scene()
  const cues = [
    { frame: 19, tick: 180 },
    { frame: 13, tick: 120 },
    { frame: 7, tick: 60 },
  ]
  assert.deepEqual(a.earlier(950), [])
  assert.deepEqual(a.earlier(960), cues)
  assert.deepEqual(a.earlier(960), [])
  a.add(98, 970, [similar])
  assert.deepEqual(a.earlier(970), [])
  assert.deepEqual(b.earlier(960), cues)
  assert.throws(() => a.add(99, 960, []))
  const c = scene([blue], [similar], [red], { now: 2400, recent: 2310, old: 1200 })
  assert.equal(c.earlier(2400).length, 6)
})

test('ambiguous outlines, isolated glimpses, insufficient time away and unsampled intervals are inconclusive', () => {
  for (const a of [
    scene([red]),
    scene([blue, similar]),
    scene([blue], [similar, blue]),
    scene([blue], [similar], [similar]),
    scene([]),
    scene([blue], []),
    scene(undefined, undefined, undefined, { old: 0 }),
    scene(undefined, undefined, undefined, { recent: 960 }),
    scene(undefined, undefined, undefined, { recent: 620 }),
    scene(undefined, undefined, undefined, { old: 760 }),
    scene(undefined, undefined, undefined, { skip: 790 }),
  ])
    assert.deepEqual(a.earlier(960), [])
  assert.deepEqual(
    scene(undefined, undefined, undefined, { now: 12000, recent: 11950 }).earlier(12000),
    [],
  )
  const empty = new Projections()
  empty.enableAppearances(['a', 'b'])
  empty.clear()
  assert.deepEqual(empty.similarAppearance('a', 960), [])
})
