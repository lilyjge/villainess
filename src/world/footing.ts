import { angle, clamp, distance, ease, mix, type Point } from '../core/plan.ts'
import { scaleOf, type Build } from '../core/body.ts'
import { stride } from '../core/walking.ts'
import { travel } from '../core/motor.ts'
import { stanceLength } from '../core/gait.ts'
import type { Body, XYZ } from './types.ts'

type Side = 'left' | 'right'
type Site = Point & Build & { yaw: number }
type Step = {
  side: Side
  to: Site
  phase: number
  travel: number
  span: number
  pivot: boolean
  close: boolean
}
export type Footing = {
  left: Site
  right: Site
  next: Side
  direct?: true // retain the chosen gait while momentum carries us to rest
  step?: Step
  support?: Record<Side, number>
}

const sides = ['left', 'right'] as const
const opposite = (s: Side) => (s === 'left' ? 'right' : 'left')
const reach = stanceLength / 2
const rad = (yaw: number) => ({ x: Math.sin(yaw), z: Math.cos(yaw) })
const point = (p: Site): Site => ({ x: p.x, z: p.z, yaw: p.yaw })

// The floor reference is between the arches. Each ankle rests a little
// behind it. Measure the next landing in world space, independent of the rig.
function rest(p: Site, side: Side, yaw = p.yaw, ahead = 0): Site {
  const { x, z } = rad(yaw)
  const size = scaleOf(p)
  const lateral = (side === 'left' ? 0.049 : -0.049) * size
  return {
    x: p.x + x * (ahead - 0.023 * size) + z * lateral,
    z: p.z + z * (ahead - 0.023 * size) - x * lateral,
    yaw,
  }
}
export function standing(p: Site): Footing {
  return { left: rest(p, 'left'), right: rest(p, 'right'), next: 'right' }
}
function error(p: Site, f: Footing, side: Side) {
  const here = f[side]
  return distance(here, rest(p, side)) + 0.08 * Math.abs(angle(here.yaw - p.yaw))
}
const restTolerance = 0.0005
export function feetReady(p: Body) {
  const f = p.feet
  return !f || (!f.step && sides.every((side) => error(p, f, side) < restTolerance))
}

const sign = (s: Side) => (s === 'left' ? 1 : -1)
export const toe = { height: 0.034, ahead: 0.16 }
// A driven contact point is at the side of the slipper. Use the same
// ankle, including withdrawal and recovery, for collisions and animation.
export function drivenFoot(
  side: Side,
  pad: XYZ,
  swing: { back: number; weight: number },
  fade: number,
) {
  const balance = fade * (1 - swing.back)
  const rest = sign(side) * 0.049
  return {
    x: rest + balance * (pad.x - rest),
    z: -0.023 + balance * (pad.z - toe.ahead),
    lift: Math.max(0, pad.y - toe.height) * balance + 0.056 * Math.sin(Math.PI * swing.back) * fade,
    shift: swing.weight * fade,
  }
}

type Stride = ReturnType<typeof stride>
function start(p: Site, f: Footing, travel: number, turn: number, gait?: Stride): Step | undefined {
  const close = travel < 1e-7 && Math.abs(turn) < 0.0001
  let side = f.next
  if (close) {
    const a = error(p, f, 'left'),
      b = error(p, f, 'right')
    if (Math.max(a, b) < restTolerance) return
    side = a > b ? 'left' : 'right'
  } else if (
    gait &&
    Math.abs(gait.left) > 0.35 &&
    error(p, f, 'left') + error(p, f, 'right') < 0.015
  ) {
    side = gait.left > 0 ? 'left' : 'right'
  } else if (Math.abs(turn) > 0.001 && error(p, f, 'left') + error(p, f, 'right') < 0.015) {
    // Open the foot on the inside of a turn first.
    side = turn > 0 ? 'left' : 'right'
  }
  const pivot = travel < 0.001
  const anchor = f[opposite(side)]
  const dir = rad(p.yaw)
  const size = scaleOf(p)
  const forward = (anchor.x - p.x) * dir.x + (anchor.z - p.z) * dir.z + 0.023 * size
  return {
    side,
    to: point(f[side]),
    phase: 0,
    travel: 0,
    span: gait
      ? gait.span * stanceLength * size
      : clamp(reach * size + forward, 0.11 * size, stanceLength * size),
    pivot,
    close,
  }
}

function destination(
  p: Body,
  step: Step,
  delta: number,
  pace: number,
  turn: number,
  gait?: Stride,
): Site {
  const a = p.active
  const next = a?.path[0]
  if (gait) {
    // Forecast the centre at touchdown from real travel. Open the leading
    // foot into free space. The trailing one closes beside it, without
    // crossing. Both use the same fore-aft lead even when backing up.
    const remaining = next ? distance(p, next) : 0
    const flight = (1 - step.phase) * (delta / pace)
    const advance = Math.min(remaining, flight + step.span * 0.49)
    const opening = sign(step.side) * gait.left > 0 ? 0.83 * step.span : 0
    const across = gait.left * Math.min(remaining, flight + opening)
    const site = rest(p, step.side, p.yaw, advance * gait.forward)
    site.x += Math.cos(p.yaw) * across
    site.z -= Math.sin(p.yaw) * across
    return site
  }
  const heading =
    a?.steering?.yaw ??
    (next
      ? Math.atan2(next.x - p.x, next.z - p.z)
      : a?.command.action === 'turn'
        ? a.command.yaw
        : a?.command.action === 'walk'
          ? a.command.facing
          : a?.seat?.yaw)
  const gap = angle((heading ?? p.yaw) - p.yaw)
  const lead = clamp(gap, -0.56, 0.56)
  if (delta < 1e-7) {
    const inside = turn * sign(step.side) > 0
    const offset = inside ? lead : clamp(lead, -0.08, 0.08)
    return rest(p, step.side, p.yaw + offset)
  }
  // Predict remaining ground travel, even if the arc is cut short by a turn.
  const remaining = next ? distance(p, next) : 0
  const ahead = Math.min(remaining, reach * scaleOf(p) + (1 - step.phase) * (delta / pace))
  return rest(p, step.side, p.yaw + lead, ahead)
}

// The slipper runs from a rounded heel to a long toe. Project two
// capsules onto the lateral axis between them and open the moving foot
// just enough to clear the support, including on a turning step.
function clearSole(moving: Site, anchor: Site, side: Side, size: number) {
  const hand = sign(side)
  const delta = hand * Math.max(-0.32, hand * angle(moving.yaw - anchor.yaw))
  const mean = anchor.yaw + delta / 2
  const nx = hand * Math.cos(mean),
    nz = -hand * Math.sin(mean)
  const spacing = (moving.x - anchor.x) * nx + (moving.z - anchor.z) * nz
  const s = 2 * hand * Math.sin(delta / 2)
  const guard = 0.082 - Math.min(-0.018 * s, 0.178 * s)
  const push = Math.max(0, guard * size - spacing)
  return { x: moving.x + push * nx, z: moving.z + push * nz, yaw: angle(anchor.yaw + delta) }
}

// Integrate only actual displacement. One ankle remains fixed through
// acceleration, braking and pivots. If blocked, finish the ongoing step
// at the new balance point and bring the trailing foot back underneath.
export function stepFeet(p: Body, before: Site, direct = false, smoothTurns = false) {
  const f = p.feet!
  const delta = distance(before, p)
  const turn = angle(p.yaw - before.yaw)
  if (p.support) return false
  if (direct) f.direct = true
  else if (f.direct && ((delta < 1e-7 && !f.step) || p.active)) delete f.direct
  const gait = f.direct && delta > 1e-7 ? stride(p.yaw, p.x - before.x, p.z - before.z) : undefined
  const size = scaleOf(p)
  const step =
    f.step ?? start(size === 1 ? before : { ...before, bodyScale: size }, f, delta, turn, gait)
  if (!step) return false
  f.step = step
  const launch = step.phase === 0
  step.travel += delta
  const planted = f[opposite(step.side)]
  const pressure =
    distance(p, planted) > distance(before, planted)
      ? clamp((distance(p, planted) / size - 0.24) / 0.05)
      : 0
  // A change of heading must not cut a long swing in half. The derivative
  // of smoothstep peaks at 1.5, so allow about 54 mm per tick in mid-air.
  const limit = clamp(
    (0.036 * size) / (distance(f[step.side], step.to) || 1e-6),
    0.043 / size,
    0.082,
  )
  // A slowly braking turn once switched from a walking step to an
  // in-place pivot in one tick. Blend the two through the last 30 cm/s.
  const turnSpan = smoothTurns ? mix(0.84, 1.43, ease(delta / 0.005)) : delta > 0.003 ? 1.43 : 0.84
  const pace = Math.min(
    limit,
    Math.max(
      pressure * 0.071,
      step.close ? 1 / 13 : 1 / 32,
      delta / step.span,
      Math.abs(turn) / turnSpan,
    ),
  )
  step.phase = Math.min(1, step.phase + pace)
  const end = destination(p, step, delta, pace, turn, gait)
  const adjust = 0.62 + 0.38 * ease((1 - step.phase) / 0.13)
  const rate = launch ? 1 : adjust * clamp((0.023 * size) / (distance(end, step.to) || 1e-9))
  step.to.x = mix(step.to.x, end.x, rate)
  step.to.z = mix(step.to.z, end.z, rate)
  step.to.yaw = launch
    ? end.yaw
    : angle(step.to.yaw + adjust * clamp(angle(end.yaw - step.to.yaw), -0.17, 0.17))
  // A sudden halt or reversal can put the estimated landing beyond reach.
  const d = distance(step.to, p)
  const radius = 0.202 * size + (1 - step.phase) * step.span
  if (d > radius) {
    step.to.x = mix(p.x, step.to.x, radius / d)
    step.to.z = mix(p.z, step.to.z, radius / d)
  }
  if (step.phase < 1) return false
  const sound = step.travel > 0.08
  f[step.side] = clearSole(step.to, f[opposite(step.side)], step.side, size)
  f.next = opposite(step.side)
  delete f.step
  return sound
}

// A half stride starts as one foot leaves the floor. Use this clock for
// weight shifts, arms and cloth even when a turn changes stride length.
export function footPhase(f: Footing) {
  const side = f.step?.side ?? f.next
  return ((side === 'right' ? 0 : 1) + (f.step?.phase ?? 0)) * Math.PI
}

export function limb(p: Site, f: Footing, side: Side) {
  const size = scaleOf(p)
  const fixed = f[side]
  const step = f.step?.side === side ? f.step : undefined
  const u = step ? ease(step.phase) : 0
  const lift = step
    ? Math.sin(step.phase * Math.PI) ** 2 *
      (step.close
        ? 0.022
        : step.pivot
          ? 0.031
          : f.direct
            ? 0.021 + (0.048 * step.span) / (stanceLength * size)
            : 0.069)
    : 0
  const ankle = travel({ ...fixed, y: 0 }, { ...(step?.to ?? fixed), y: 0 }, u, lift)
  const target = step
    ? clearSole(
        {
          x: ankle.x,
          z: ankle.z,
          yaw: fixed.yaw + angle(step.to.yaw - fixed.yaw) * u,
        },
        f[opposite(side)],
        side,
        size,
      )
    : fixed
  const dx = target.x - p.x
  const dz = target.z - p.z
  const dir = rad(p.yaw)
  return {
    x: dx * dir.z - dz * dir.x,
    z: dx * dir.x + dz * dir.z,
    lift: Math.max(ankle.y * size, f.support?.[side] ?? 0),
    yaw: angle(target.yaw - p.yaw),
    roll: f.support?.[side] ? 0 : ankle.y * 2.45,
    sign: sign(side),
  }
}
// Planted positions, support heights and swing spans are in metres.
// Both the skeleton and the headless support solve operate in bind units.
export function bindFoot(p: Site, f: Footing, side: Side) {
  const a = limb(p, f, side)
  const size = scaleOf(p)
  a.x /= size
  a.z /= size
  a.lift /= size
  return a
}
type Leg = {
  foot: Point & { lift: number }
  socket: XYZ
  length: number
  ankle: number
}

// Move a little toward a late supporting foot. Both legs constrain the
// remaining vertical distance from ankle to socket by the same geometry.
export function fitPelvis(legs: Leg[], x: number, y: number, z: number, offset = 0) {
  let lateral = x + offset,
    fore = z,
    sink = 0
  for (const { foot, socket } of legs) {
    const dx = foot.x - socket.x - x
    const dz = foot.z - socket.z - z
    const reach = Math.hypot(dx, dz)
    const shift = clamp(0.54 * (reach - 0.275) - foot.lift, 0, 0.066) / (reach || 1)
    lateral += dx * shift
    fore += dz * shift
  }
  for (const { foot, socket, length, ankle } of legs) {
    const planar = (foot.x - socket.x - lateral) ** 2 + (foot.z - socket.z - fore) ** 2
    const required = socket.y + y - ankle - foot.lift - Math.sqrt(Math.max(0, length ** 2 - planar))
    sink = clamp(Math.max(sink, required), 0, 0.078)
  }
  return { lateral, fore, sink }
}

// Measured from the neutral rig. The headless body can take a step with
// the same support limits, without loading bones or graphics libraries.
const legLength = Math.hypot(0.013, 0.455, 0.024) + Math.hypot(0.01, 0.441, 0.047) - 0.0004
export function walkingHips(
  site: Site,
  feet: Footing,
  side: number,
  drop: number,
  counter: number,
) {
  const roll = -side * 0.78
  const legs = sides.map((s) => {
    const width = 0.072 * sign(s)
    const x = width * Math.cos(roll)
    return {
      foot: bindFoot(site, feet, s),
      socket: {
        x: x * Math.cos(counter),
        y: 0.977 + width * Math.sin(roll),
        z: x * Math.sin(counter),
      },
      length: legLength,
      ankle: 0.081,
    }
  })
  return fitPelvis(legs, side, -drop, 0)
}

export function validFeet(p: Body) {
  const f = p.feet
  if (f === undefined) return true
  if (f?.direct !== undefined && f.direct !== true) return false
  const ok = (s: Site) => !!s && [s.x, s.z, s.yaw].every(Number.isFinite) && distance(s, p) < 1.25
  if (!f || !sides.includes(f.next) || !sides.every((s) => ok(f[s]))) return false
  if (
    f.support !== undefined &&
    (!f.support ||
      !sides.every(
        (s) => Number.isFinite(f.support![s]) && f.support![s] >= 0 && f.support![s] <= 0.14,
      ))
  )
    return false
  const step = f.step
  return (
    step === undefined ||
    !!(
      step &&
      ok(step.to) &&
      sides.includes(step.side) &&
      typeof step.pivot === 'boolean' &&
      typeof step.close === 'boolean' &&
      Number.isFinite(step.phase) &&
      step.phase >= 0 &&
      step.phase < 1 &&
      Number.isFinite(step.travel) &&
      step.travel >= 0 &&
      step.travel <= 1 &&
      Number.isFinite(step.span) &&
      step.span >= 0.11 * scaleOf(p) &&
      step.span <= stanceLength * scaleOf(p)
    )
  )
}
