import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mj } from '../src/physical/mj.ts'
import { type Vec, type ObjectSetup, xyz, hz } from '../src/physical/schema.ts'
import { pick } from '../src/physical/contact.ts'
import { applyLoads } from '../src/physical/forces.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

const block: ObjectSetup = { at: [0, 1, 0], size: [0.4, 0.25, 0.3], kg: 1 }
const free = (...objects: ObjectSetup[]) =>
  new PhysicalWorld({ name: 'Force calibration', people: [], objects })
const near = (actual: number, expected: number, tolerance = 1e-9) =>
  assert(Math.abs(actual - expected) < tolerance, actual + ' vs ' + expected)

test('a ray hits the first physical surface and a fixed screen blocks an external push', () => {
  const shield: ObjectSetup = { at: [0, 1, 0.5], size: [0.5, 0.5, 0.03], fixed: true }
  const w = free(block, shield)
  try {
    assert.equal(pick(w, [0, 1, 1], [0, 0, -1]), undefined)
    assert.equal(pick(w, [0, 1, 1], [0, 0, 0]), undefined)
    assert.throws(() => w.disturb('loose1', [0, 0, -1]))
    assert.throws(() => w.disturb('loose0', [1, 0, 0], 1, 0, [1, Infinity, 0]))
    const target = pick(w, [0.14, 1, -2], [0, 0, 3])!
    assert.equal(target.body, 'loose0')
    near(target.point[0], 0.14)
    near(target.point[2], -0.15)
    assert.equal(w.loads.length, 0)
  } finally {
    w.free()
  }
})
test('an off-centre push on a turning compound agrees with native point forces throughout motion', () => {
  const w = free({
    ...block,
    orientation: [0, Math.SQRT1_2, 0, Math.SQRT1_2],
    spin: [0.4, -0.5, 0.6],
    pieces: [{ at: [0.25, 0, 0], size: [0.1, 0.1, 0.1], kg: 0.48 }],
  })
  const { model: m, data: d } = w
  const truth = new mj.DoubleBuffer(m.nv),
    measured = new mj.DoubleBuffer(m.nv)
  try {
    const { body, point } = pick(w, [0.09, 1, 1], [0, 0, -1])!
    near(point[0], -0.2)
    near(point[2], 0.09)
    const id = w.body(body)
    const force: Vec = [0.5, 5, -1.4]
    w.disturb(body, force, 12, 0, point)
    for (let tick = 0; tick < 12; tick++) {
      const place = w.at(body)
      const basis = d.xmat
      for (let j = 0; j < 3; j++)
        for (let k = 0; k < 3; k++) place[j] += basis[id * 9 + 3 * j + k] * point[k]
      truth.GetView().fill(0)
      mj.mj_applyFT(m, d, force, [0, 0, 0], place, id, truth)
      applyLoads(m, d, w.bodies, w.loads)
      measured.GetView().fill(0)
      mj.mj_applyFT(
        m,
        d,
        xyz(d.xfrc_applied, id * 2),
        xyz(d.xfrc_applied, id * 2 + 1),
        xyz(d.xipos, id),
        id,
        measured,
      )
      for (let j = 0; j < m.nv; j++) near(measured.GetView()[j], truth.GetView()[j])
      w.step()
    }
    w.step()
    assert(d.xfrc_applied.every((v: number) => v === 0))
  } finally {
    truth.delete()
    measured.delete()
    w.free()
  }
})
test('opposite pushes form a pure couple, and cancellation leaves the delivered impulse intact', () => {
  const w = free({ ...block, size: [0.4, 0.4, 0.4] })
  try {
    const f: Vec = [0, 2, 0]
    const point: Vec = [0.1, 0, 0]
    w.disturb('loose0', f, 12, 0, point)
    w.disturb('loose0', [0, -2, 0], 12, 0, [-0.1, 0, 0])
    f[1] = 100
    point[1] = 1
    w.advance(3)
    const t = w.tick / hz
    near(w.data.qvel[1], -9.81 * t)
    const spin = w.data.qvel[5]
    near(spin, (0.4 * t) / (0.4 ** 2 / 6), 0.0001)
    assert(w.cancelLoad(0) && w.cancelLoad(1))
    assert(!w.cancelLoad(0))
    const copy = new PhysicalWorld(w.fixture, JSON.parse(JSON.stringify(w.save())))
    try {
      w.advance(12)
      copy.advance(12)
      assert.deepEqual(w.save(), copy.save())
      near(w.data.qvel[5], spin)
      near(w.data.qvel[1], (-9.81 * w.tick) / hz)
    } finally {
      copy.free()
    }
  } finally {
    w.free()
  }
})
