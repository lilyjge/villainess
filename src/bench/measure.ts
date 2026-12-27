import {
  g,
  height,
  hz,
  pad,
  period,
  setup,
  size,
  startX,
  tolerance as tol,
  top,
  type Engine,
  type Trial,
} from './fixture.ts'
import type { Sample } from './run.ts'

export function yaw({ rotation: [x, y, z, w] }: Sample) {
  return Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y))
}
function bottom({ rotation: [x, y, z, w], y: centre }: Sample) {
  return (
    centre -
    (Math.abs(2 * (x * y + w * z)) * size[0] +
      Math.abs(1 - 2 * (x * x + z * z)) * size[1] +
      Math.abs(2 * (y * z - w * x)) * size[2]) /
      2
  )
}
export function measure(engine: Engine, t: Trial, rows: Sample[]) {
  const end = rows.at(-1)!,
    dt = rows[1].time,
    { z } = setup(t)
  const flags: string[] = []
  const check = (ok: boolean, reason: string) => {
    if (!ok) flags.push(reason)
  }
  const peak = (fn: (s: Sample) => number) => Math.max(...rows.map(fn))
  const first = rows.find((s) => s.force > 0.1)?.time ?? null
  const drift = peak((s) => Math.hypot(s.x - startX, s.z - z))
  const penetration = peak((s) => Math.max(0, top - bottom(s)))
  const result = {
    flags,
    first,
    peakForce: peak((s) => Math.abs(s.force)),
    impulse: end.impulse,
    dx: end.x - startX,
    dz: end.z - z,
    yaw: yaw(end),
    base: end.base,
    work: end.work,
    saturated: end.saturated,
    peakAngle: peak((s) => s.q),
    slip: rows.find((s) => Math.hypot(s.x - startX, s.z - z) > tol.slip)?.time ?? null,
    support: engine === 'Driven' || t.drop ? null : end.momentum + end.impulse,
    peakSupport: engine === 'Driven' || t.drop ? null : peak((s) => Math.abs(s.support)),
    penetration,
    drift,
    rest: end.y - height,
    rebound: 0,
    period: 0,
    overlap: 0,
    remaining: 0,
    afterCancel: 0,
  }
  if (t.pendulum) {
    const crossings = rows.filter((s, i) => i && s.q <= 0 && rows[i - 1].q > 0)
    result.period = crossings.length >= 2 ? crossings[1].time - crossings[0].time : 0
    check(Math.abs(result.period - period) < tol.periodFraction * period, 'pendulum period')
  } else if (t.drop) {
    result.rebound = peak((s) => (s.time >= (first ?? Infinity) ? s.y - height : 0))
    check(
      first !== null && Math.abs(first - Math.sqrt((2 * t.drop) / g)) <= tol.impactSteps * dt,
      'impact timing',
    )
    check(penetration <= tol.penetration, 'penetration')
    check(Math.abs(result.rest) <= tol.rest, 'rest height')
    check(drift <= tol.drift, 'lateral drift')
    check(Math.abs(result.rebound - t.drop * (t.elastic ? 0.55 : 0) ** 2) <= tol.rebound, 'rebound')
  } else {
    if (t.stop) {
      result.overlap = peak((s) =>
        s.time <= (t.remove ?? Infinity) / hz
          ? Math.max(0, s.tipX + pad - (startX - size[0] / 2))
          : 0,
      )
      check(result.overlap <= tol.barrier, 'crossed stop')
      check(Math.abs(end.q) < tol.recovery, 'return')
      if (t.remove) check(result.peakAngle > 0.3, 'did not recover')
    }
    if (t.mobile)
      check(peak((s) => Math.abs(s.momentum + s.impulse)) < tol.railMomentum, 'rail momentum')
    if (t.cancel) {
      const at = rows[Math.round(t.cancel / (hz * dt))]
      result.remaining = end.impulse - at.impulse
      result.afterCancel = end.x - at.x
      check(
        rows.every((s) => s.time <= at.time || s.torque === 0),
        'residual motor',
      )
    }
  }
  return result
}
