import { hz } from '../core/gait.ts'
import { oscillator, type Oscillation } from '../core/oscillator.ts'
import { clamp, ease, type Point } from '../core/plan.ts'
import type { Body } from './types.ts'

// Trunk lean (radians), lower cloth travel (metres) and torsion (radians).
// The two horizontal pairs stay in world space while the wearer turns.
export type Inertia = {
  x: Oscillation
  z: Oscillation
  alongX: Oscillation
  alongZ: Oscillation
  twist: Oscillation
}
export function atEquilibrium(): Inertia {
  return { x: [0, 0], z: [0, 0], alongX: [0, 0], alongZ: [0, 0], twist: [0, 0] }
}
const valid = (q: Oscillation, limit: number, speed: number) =>
  Array.isArray(q) &&
  q.length === 2 &&
  q.every(Number.isFinite) &&
  Math.abs(q[0]) <= limit &&
  Math.abs(q[1]) <= speed
export function validInertia(inertia: Inertia) {
  return (
    !!inertia &&
    valid(inertia.x, 0.3, 6) &&
    valid(inertia.z, 0.3, 6) &&
    valid(inertia.alongX, 0.18, 2) &&
    valid(inertia.alongZ, 0.18, 2) &&
    valid(inertia.twist, 0.65, 8)
  )
}

const gravity = 9.81
const balance = oscillator(19, 0.87, 1 / hz)
const hang = oscillator(Math.sqrt(gravity / 0.72 + 46), 0.54, 1 / hz)
const twist = oscillator(10.7, 0.58, 1 / hz)

function settle(q: Oscillation) {
  if (Math.abs(q[0]) < 1e-6 && Math.abs(q[1]) < 1e-5) q[0] = q[1] = 0
}

export function advanceInertia(q: Inertia, from: Point, to: Point, prevSpin: number, spin: number) {
  // The realised acceleration, even if a planned step was vetoed. Limit
  // abrupt changes at a contact to what the soft tissues transmit here.
  const dx = (to.x - from.x) * hz,
    dz = (to.z - from.z) * hz
  const mag = Math.hypot(dx, dz)
  const attenuate = mag ? Math.min(1, 5 / mag) : 1
  const ax = dx * attenuate,
    az = dz * attenuate
  // Part of the resultant inclination is taken by foot placement and hips.
  const target = mag ? (0.43 * Math.atan2(Math.min(mag, 5), gravity)) / mag : 0
  balance(q.x, 19 ** 2 * dx * target)
  balance(q.z, 19 ** 2 * dz * target)
  // The hanging material instead lags the support and resists rotation.
  hang(q.alongX, -0.79 * ax)
  hang(q.alongZ, -0.79 * az)
  twist(q.twist, -0.78 * clamp((spin - prevSpin) * hz, -27, 27) - 1.8 * spin)
  if (!mag) {
    settle(q.x)
    settle(q.z)
    settle(q.alongX)
    settle(q.alongZ)
  }
  if (!spin && !prevSpin) settle(q.twist)
}

type Frame = { yaw: number; inertia?: Inertia; bend?: number; support?: Body['support'] }
function free(p: Frame) {
  return (1 - ease((p.bend ?? 0) / 0.11)) * (1 - ease((p.support?.descent ?? 0) / 16))
}
export function bank(p: Frame) {
  const q = p.inertia
  if (!q || (!q.x[0] && !q.z[0])) return
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    f = free(p)
  return {
    pitch: f * clamp((s * q.x[0] + c * q.z[0]) * 0.71, -0.087, 0.087),
    roll: -f * clamp(c * q.x[0] - s * q.z[0], -0.12, 0.12),
  }
}
export function lag(p: Frame) {
  const q = p.inertia
  if (!q) return
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw),
    f = free(p)
  const sideways = c * q.alongX[0] - s * q.alongZ[0]
  const forward = s * q.alongX[0] + c * q.alongZ[0]
  return {
    // The hanging material extends downward, opposite the trunk.
    pitch: -f * clamp(forward / 0.72, -0.056, 0.056),
    roll: f * clamp(sideways / 0.72, -0.052, 0.052),
    twist: f * clamp(q.twist[0], -0.26, 0.26),
  }
}
