import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  applicable,
  engines,
  hz,
  limit,
  period,
  length,
  startX,
  size,
  pad,
  tolerance as tol,
  trials,
} from '../src/bench/fixture.ts'
import { measure } from '../src/bench/measure.ts'
import { openBench, run } from '../src/bench/run.ts'

for (const engine of engines) {
  for (const steps of [12, 24]) {
    test(`${engine} at ${hz * steps} Hz • desk, stall, cancellation and calibration`, () => {
      const results = new Map()
      for (const t of trials.filter((t) => applicable(engine, t))) {
        const rows = run(engine, t, steps)
        const m = measure(engine, t, rows)
        results.set(t.name, m)
        for (const r of rows) {
          assert(
            [r.x, r.y, r.z, r.q, r.w, r.force, r.support, r.work, ...r.rotation].every(
              Number.isFinite,
            ),
          )
          assert(Math.abs(r.torque) <= limit)
        }
        if (t.elastic && engine === 'Rapier') {
          // Preserve failures in the report. A different contact algorithm
          // may fix the lateral drift without changing this test.
          assert(m.first && m.rebound > 0)
          assert(m.flags.every((flag) => flag === 'lateral drift' || flag === 'rest height'))
        } else if (t.stop && engine === 'Driven') {
          assert(m.overlap > 0.1)
        } else assert.deepEqual(m.flags, [], t.name + ' ' + m.flags)
        if (t.pendulum) assert(Math.abs(m.period - period) < 0.02)
        if (t.mobile) assert(m.base < -0.2 && m.dx > 0.02 && m.dx < 0.08)
        if (t.stop && engine !== 'Driven') {
          assert(Math.abs(rows[32 * steps].w) < 0.02)
          assert.equal(rows[32 * steps].torque, limit)
          // At rest the perpendicular lever balances the saturated torque.
          const lever = Math.sqrt(length ** 2 - (startX - size[0] / 2 - pad) ** 2)
          assert(Math.abs(rows[32 * steps].force * lever - limit) < 0.02)
          assert(m.support! > 1)
          if (t.remove) assert(rows.slice(36 * steps + 1).every((s) => s.force === 0))
        }
        if (t.cancel) {
          const cut = rows[t.cancel * steps]
          if (t.cancel === 23) {
            assert(cut.force > 0 && cut.x > rows[0].x && m.afterCancel > 0)
            if (engine !== 'Driven') assert(m.remaining > 0)
          } else assert.equal(cut.force, 0)
        }
      }
      const light = results.get('Centre'),
        heavy = results.get('Heavy'),
        offset = results.get('Offset')
      assert(light.dx > 0.1 && light.impulse > 0)
      assert(Math.abs(offset.yaw) > Math.abs(light.yaw) + 0.25)
      if (engine === 'Driven') assert(heavy.dx > 0.1)
      else {
        assert(heavy.slip === null && heavy.saturated > light.saturated)
        assert(results.get('Rough').dx < 0.01 && heavy.work < light.work)
        assert(results.get('Cancel touching').dx < light.dx / 2)
      }
    })
  }

  for (const steps of [12, 24])
    test(
      engine +
        ' at ' +
        hz * steps +
        ' Hz • serialized before and during contact, restored into a new solver',
      () => {
        for (const t of trials.filter((t) => applicable(engine, t))) {
          const expected = run(engine, t, steps)
          const contact = expected.findIndex((r) => r.force > 0.1)
          const cuts = contact > 0 ? [contact - 1, contact] : [200]
          if (t.cancel) cuts.push(t.cancel * steps)
          if (t.remove) cuts.push(t.remove * steps + 1)
          const bench = openBench(engine, t, steps)
          try {
            let i = 0
            for (const cut of cuts.sort((a, b) => a - b)) {
              while (i < cut) {
                bench.step()
                i++
              }
              const save = JSON.parse(JSON.stringify(bench.save()))
              const actual = run(engine, t, steps, save)
              assert.equal(actual.length, expected.length - cut)
              // Include every force sample and cumulative impulse/work.
              assert(
                JSON.stringify(actual) === JSON.stringify(expected.slice(cut)),
                t.name + ' at ' + cut,
              )
              assert.throws(
                () => run(engine, t, steps, { ...save, version: 'different' }),
                /Incompatible/,
              )
            }
          } finally {
            bench.free()
          }
        }
      },
    )
}

test('engine and step comparisons use the same drive and outcome bands', () => {
  for (const t of trials.filter((t) => !t.drop && !t.pendulum)) {
    const ref = measure('Rapier', t, run('Rapier', t))
    for (const engine of ['Rapier', 'MuJoCo'] as const)
      for (const n of [12, 24]) {
        const m = measure(engine, t, run(engine, t, n))
        assert(Math.hypot(m.dx - ref.dx, m.dz - ref.dz) < tol.distance, t.name)
        assert(Math.abs(m.base - ref.base) < tol.distance, t.name)
        assert(Math.abs(m.yaw - ref.yaw) < tol.angle, t.name)
        assert(Math.abs(m.impulse - ref.impulse) < tol.impulse, t.name)
      }
  }
})
