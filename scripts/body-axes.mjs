// node scripts/body-axes.mjs
// Start a fresh free body for each pulse. Gravity acts on all links, but
// no floor reaction, postural drive or preceding motor can move this joint.
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { mj } from '../src/physical/mj.ts'
import { hz } from '../src/physical/schema.ts'
import { PhysicalWorld, version } from '../src/physical/world.ts'

const modes = ['position', 'velocity', 'effort']
const signs = [-1, 1]
const round = (n) => Number(n.toPrecision(7))
const zero = (n) => n === 0

function pulse(fixture, joint, mode, sign) {
  const w = new PhysicalWorld(fixture)
  const step2 = mj.mj_step2
  try {
    const a = w.rigs[0].axes.find((axis) => axis.name === joint)
    const label = [fixture.name, fixture.people[0].scale, hz * w.substeps, joint, mode, sign].join(
      ' ',
    )
    const start = w.data.qpos[a.q]
    const cap = a.effort * (mode === 'effort' ? 0.12 : 0.22)
    const value =
      mode === 'position' ? start + sign * 0.025 : mode === 'velocity' ? sign : sign * 2 * a.effort
    assert(w.request(0, { kind: 'off', system: 'posture', duration: 4 }))
    assert(w.request(0, { kind: 'joint', joint, mode, value, cap, duration: 4 }))
    let peak = 0,
      samples = 0
    // Observe the solver's actual output at every substep, including
    // the tick after cancellation. Passive motion elsewhere is expected.
    mj.mj_step2 = (m, d) => {
      step2(m, d)
      const nm = d.actuator_force[a.u]
      assert(
        d.ctrl.every((n, i) => n === (i === a.u ? nm : 0)),
        label,
      )
      assert(
        d.qfrc_actuator.every((n, i) => n === (i === a.v ? nm : 0)),
        label,
      )
      assert(d.qfrc_applied.every(zero) && d.xfrc_applied.every(zero), label)
      if (w.tick === 0) {
        assert.equal(d.ncon, 0, label)
        assert(Math.abs(nm) <= cap, label)
        if (mode === 'effort') assert.equal(nm, sign * cap, label)
        else if (!samples) {
          // The stationary first sample distinguishes a position servo
          // from a velocity servo even when both move the same way.
          const drive = mode === 'position' ? 0.025 * a.kp : a.kd
          const expected = Math.max(-cap, Math.min(cap, d.qfrc_bias[a.v] + sign * drive))
          assert(Math.abs(nm - expected) < 1e-9 * a.kp, label)
        }
        peak = Math.max(peak, Math.abs(nm))
      } else assert.equal(nm, 0, label)
      samples++
    }
    w.step()
    const end = w.data.qpos[a.q],
      speed = w.data.qvel[a.v]
    assert(peak > 0 && sign * (end - start) > 0.0001 && sign * speed > 0, label)
    assert(end > a.range[0] && end < a.range[1], label)
    assert(w.cancel(1) && !w.cancel(1))
    w.step()
    assert.equal(samples, 2 * fixture.substeps)
    return { deltaRad: round(end - start), radPerS: round(speed), peakNm: round(peak) }
  } finally {
    mj.mj_step2 = step2
    w.free()
  }
}

function sweep(detailed, scale, baseHz) {
  const name = detailed ? 'detailed' : 'grouped'
  const person = { x: 0, z: 0, scale, elevation: 1, balance: 'off' }
  if (detailed) Object.assign(person, { eyes: true, fingers: true })
  const fixture = { name, people: [person], substeps: baseHz / hz, refine: false }
  const w = new PhysicalWorld(fixture)
  const { axes, weight } = w.rigs[0]
  w.free()
  assert.equal(axes.length, detailed ? 66 : 38)
  const readings = axes.map(({ name: joint, effort }) => {
    const row = { joint, limitNm: round(effort) }
    for (const mode of modes) row[mode] = signs.map((sign) => pulse(fixture, joint, mode, sign))
    return row
  })
  const pulses = readings.flatMap((row) => modes.flatMap((mode) => row[mode]))
  const deltas = pulses.map((p) => Math.abs(p.deltaRad))
  const summary = {
    name,
    scale,
    baseHz,
    massKg: round(weight / 9.81),
    joints: axes.length,
    pulses: pulses.length,
    minRad: Math.min(...deltas),
    maxRad: Math.max(...deltas),
  }
  console.log(
    name,
    scale,
    baseHz,
    pulses.length,
    'pulses, |radians|',
    summary.minRad,
    'to',
    summary.maxRad,
  )
  return { ...summary, readings }
}

const results = []
for (const baseHz of [720, 1440])
  for (const scale of [0.9, 1.08])
    for (const detailed of [false, true]) results.push(sweep(detailed, scale, baseHz))

mkdirSync('test-results/body', { recursive: true })
writeFileSync(
  'test-results/body/axes.json',
  JSON.stringify({
    version,
    tickHz: hz,
    signs,
    protocol:
      'One free-flight tick with only this drive active. Position ±0.025 rad from rest, velocity ±1 rad/s, both capped at 22% of rating. Effort ±200% capped at 12%. Each sign starts fresh. Peak absolute Nm at solver rate. Cancel and verify zero output for a full tick.',
    results,
  }) + '\n',
)
