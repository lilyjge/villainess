import assert from 'node:assert/strict'
import { test } from 'node:test'
import { pour } from '../src/content/pour.ts'
import { start } from '../src/content/physical.ts'
import { local } from '../src/physical/contact.ts'
import { drop, parcelMass } from '../src/physical/fluid.ts'
import { build } from '../src/physical/room.ts'
import { sub, xyz, type Fixture, type Vec } from '../src/physical/schema.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

test('internal liquid forces conserve linear and angular momentum and dissipate relative motion', () => {
  const f: Fixture = {
    name: 'free parcel pair',
    people: [],
    fluid: {
      spacing: 0.022,
      density: 983,
      points: [
        [0.12, 2, 0.04],
        [0.142, 2, 0.04],
      ],
    },
  }
  const w = new PhysicalWorld(f)
  try {
    const { model: m, data: d, liquid } = w
    assert(liquid)
    const [a, b] = liquid.ids
    const v = (id: number) => m.jnt_dofadr[m.body_jntadr[id]]
    const force = (id: number) => xyz(d.xfrc_applied, 2 * id)
    const probe = (delta: number, rate: number) => {
      d.xfrc_applied.fill(0)
      d.xpos[b * 3] = 0.12 + delta
      d.qvel[v(b)] = rate
      liquid.apply(d)
      const left = force(a),
        right = force(b)
      assert(Math.abs(left[0] + right[0]) < 1e-14)
      assert.equal(Math.hypot(...left.slice(1), ...right.slice(1)), 0)
      assert.equal(
        Math.hypot(...xyz(d.xfrc_applied, 2 * a + 1), ...xyz(d.xfrc_applied, 2 * b + 1)),
        0,
      )
      return right[0]
    }
    assert(probe(0.02, 0) > 0)
    assert(probe(0.024, 0) < 0)
    assert(probe(0.022, 0.15) < 0)
    assert(probe(0.022, -0.15) > 0)
    assert.equal(probe(0.041, 0), 0)
  } finally {
    w.free()
  }
})
test('refining a pour changes the sampling but preserves the liquid mass, centre and extents', () => {
  for (const trial of ['tip', 'narrow'] as const) {
    const coarse = pour(trial)
    const fine = pour(trial, 4)
    const initial = (fluid: NonNullable<Fixture['fluid']>) => {
      const { points, spacing } = fluid
      return [
        parcelMass(fluid) * points.length,
        ...[0, 1, 2].flatMap((i) => {
          const values = points.map((point) => point[i])
          return [
            Math.min(...values) - spacing / 2,
            Math.max(...values) + spacing / 2,
            values.reduce((a, b) => a + b, 0) / values.length,
          ]
        }),
      ]
    }
    assert.equal(fine.fixture.fluid!.points.length, 64)
    const before = initial(coarse.fixture.fluid!)
    const after = initial(fine.fixture.fluid!)
    assert(Math.abs(before[0] - 0.373248) < 1e-12)
    assert(before.every((x, i) => Math.abs(x - after[i]) < 1e-12))
    assert.deepEqual(coarse.commands, fine.commands)
    assert.deepEqual(coarse.fixture.objects, fine.fixture.objects)
    assert.deepEqual(coarse.fixture.lids, fine.fixture.lids)
  }
})

test('a hand tips a free hinge and the liquid loads the receiving bowl after the flight', () => {
  const s = pour(),
    w = start(s)
  try {
    const bowl = w.body('loose0'),
      cup = w.body('lid0')
    const { ids, fluid } = w.liquid!
    const mass = ids.reduce((n, i) => n + w.model.body_mass[i], 0)
    assert(Math.abs(mass - parcelMass(fluid) * 27) < 1e-12)
    assert.equal(w.loads.length, 0)
    assert.equal(w.model.neq, 0)
    let handContact = 0,
      impulse = 0
    let checkpoint
    for (let i = 0; i < 155; i++) {
      w.step()
      for (const hit of w.impacts) {
        const [a, b] = [hit.a, hit.b].map((g) => w.model.geom_bodyid[g])
        if ([a, b].includes(cup) && [a, b].some((id) => w.names[id].startsWith('p0_')))
          handContact += hit.normalImpulse
        if (a === bowl && ids.includes(b)) impulse -= hit.impulse[1]
        if (b === bowl && ids.includes(a)) impulse += hit.impulse[1]
      }
      if (w.tick === 89) checkpoint = JSON.parse(JSON.stringify(w.save()))
    }
    assert(handContact > 0.1 && impulse < -1)
    assert(w.joint('lid0') > 1.25)
    const captured = ids.map((id) => local(w, bowl, sub(xyz(w.data.xpos, id), w.at('loose0'))))
    assert(
      captured.every(([x, y, z]) => Math.abs(x) < 0.15 && Math.abs(z) < 0.15 && y > 0 && y < 0.09),
    )
    const other = new PhysicalWorld(checkpoint.fixture, checkpoint)
    try {
      other.advance(w.tick - other.tick)
      assert(JSON.stringify(other.save()) === JSON.stringify(w.save()))
    } finally {
      other.free()
    }
  } finally {
    w.free()
  }
})
test('the same liquid stays in a level cup without a hand, and does not follow a misplaced bowl', () => {
  for (const change of ['level', 'miss'] as const) {
    const w = start(pour(change))
    try {
      w.advance(change === 'level' ? 105 : 134)
      const points = w.liquid!.ids.map((id) => xyz(w.data.xpos, id))
      if (change === 'level') {
        assert(Math.abs(w.joint('lid0')) < 0.02)
        assert(
          points.every(
            ([x, y, z]) => Math.abs(x + 0.17) < 0.05 && y > 1.17 && z > 0.37 && z < 0.49,
          ),
        )
      } else {
        // A splash can pass the near wall in X while below or beyond the
        // bowl. Count centres in the receiver’s actual moving frame.
        for (const p of points) {
          const [x, y, z] = local(w, w.body('loose0'), sub(p, w.at('loose0')))
          assert(!(Math.abs(x) < 0.15 && Math.abs(z) < 0.15 && y > 0 && y < 0.09))
        }
        assert(points.some(([, y]) => y < 1.05))
      }
    } finally {
      w.free()
    }
  }
})
test('the parcel grid rejects coincident samples and bounds cost before compilation', () => {
  const f = pour().fixture
  const [point] = f.fluid!.points
  for (const points of [[point, point], [], Array<Vec>(257).fill(point)])
    assert.throws(() => build({ ...f, fluid: { ...f.fluid!, points } }), /fluid|spacing/)
  assert(build(f).xml.includes(drop(0)))
})
