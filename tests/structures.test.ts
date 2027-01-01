import assert from 'node:assert/strict'
import { test } from 'node:test'
import { start, type Study } from '../src/content/physical.ts'
import { drape } from '../src/content/cord.ts'
import { joined } from '../src/content/seams.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { build } from '../src/physical/room.ts'
import { linkName } from '../src/physical/cord.ts'

function replay(s: Study, at: number, end: number, steps = 12) {
  const f = structuredClone(s)
  f.fixture.substeps = steps
  const w = start(f)
  try {
    w.advance(at)
    const save = JSON.parse(JSON.stringify(w.save()))
    const restored = new PhysicalWorld(save.fixture, save)
    try {
      w.advance(end - at)
      restored.advance(end - at)
      assert.equal(JSON.stringify(restored.save()), JSON.stringify(w.save()))
    } finally {
      restored.free()
    }
    return w
  } catch (e) {
    w.free()
    throw e
  }
}

test('a free articulated line sags over either support and loads the slide, a rigid line stays level', () => {
  for (const steps of [12, 24]) {
    for (const [rigid, width] of [
      [false, 0.046],
      [false, 0.112],
      [true, 0.046],
    ] as const) {
      const w = replay(drape(rigid, width), 14, 118, steps)
      try {
        const centre = w.at(linkName(0, 8))[1]
        const end = w.at(linkName(0, 0))[1]
        assert(Math.abs(w.model.body_subtreemass[w.body(linkName(0, 0))] - 0.136) < 1e-9)
        assert(Math.abs(w.joint('leaf0') - 0.068) < 0.001)
        assert(centre > 1.035 && centre < 1.05)
        assert(rigid ? Math.abs(centre - end) < 0.001 : centre - end > 0.245)
        const peg = w.body('leaf0')
        const load = w.contacts.filter((c) =>
          [c.a, c.b].some((g) => w.model.geom_bodyid[g] === peg),
        )
        assert(load.some((c) => c.force > 0.1))
        assert.equal(w.model.neq, 0)
      } finally {
        w.free()
      }
    }
  }
})
test('an unloaded slide creeps under 2.5 mm in 130 ticks, a line too far to one side slides off', () => {
  const bare = drape()
  delete bare.fixture.cords
  for (const s of [bare, drape(false, 0.046, 0.243)]) {
    const w = start(s)
    try {
      w.advance(130)
      if (s === bare) assert(w.joint('leaf0') < 0.0025)
      else {
        assert(w.joint('leaf0') > 0.03)
        assert(w.at(linkName(0, 0))[1] < 0.03)
        assert(w.at(linkName(0, 16))[1] < 0.03)
      }
    } finally {
      w.free()
    }
  }
})
test('a failed seam stays open after restore and the same motors lift a reinforced pair', () => {
  for (const limit of [2.8, 35, 180]) {
    const w = replay(joined(limit), 214, 276)
    try {
      assert(w.at('loose0')[1] > 1.2)
      assert.equal(w.at('loose1')[1] > 1.15, limit > 3)
      assert.equal(w.data.eq_active[0], limit > 3 ? 1 : 0)
      const event = w.bonds!.state[0]
      if (limit < 3) assert.equal(event.broken?.tick, 210)
      w.advance(90)
      if (limit === 35) assert.equal(event.broken?.tick, 337)
      assert.equal(event.peak > limit, limit < 180)
      assert.equal(w.data.eq_active[0], limit < 180 ? 0 : 1)
      const corrupt = w.save()
      corrupt.seams![0] = { peak: limit + 1 }
      assert.throws(() => new PhysicalWorld(corrupt.fixture, corrupt), /seam/)
      delete corrupt.seams
      assert.throws(() => new PhysicalWorld(corrupt.fixture, corrupt), /seam/)
    } finally {
      w.free()
    }
  }
})
test('broken before liftoff on an alternative base, a second constraint retains its own state', () => {
  const s = joined(2.8, true)
  s.fixture.objects!.push(
    { at: [1, 1, 0.5], size: [0.08, 0.05, 0.07], fixed: true },
    { at: [1, 0.91, 0.5], size: [0.03, 0.04, 0.05], kg: 0.04 },
  )
  s.fixture.bonds!.push({ a: 2, b: 3, limitN: 1.5 })
  const w = replay(s, 170, 255)
  try {
    const [a, b] = w.bonds!.state
    assert(a.broken && a.broken.tick < 205)
    assert(!b.broken && b.peak > 0)
    assert(w.at('loose1')[1] < 1 && w.at('loose3')[1] > 0.909)
  } finally {
    w.free()
  }
})
test('invalid bonds and degenerate lengths fail before native model construction', () => {
  const f = joined().fixture
  assert.throws(() => build({ ...f, bonds: [{ a: 0, b: 0, limitN: 1 }] }), /bond/)
  assert.throws(() => build({ ...f, bonds: [...f.bonds!, { a: 1, b: 0, limitN: 1 }] }), /bond/)
  const cord = drape().fixture
  cord.cords![0].links = 0
  assert.throws(() => build(cord), /strand/)
})
