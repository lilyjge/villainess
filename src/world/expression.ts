// Deliberate facial movement is independent of speech, gaze and gross motion.
// This describes visible geometry, never a person's feelings or intentions.
import { ease, mix } from '../core/plan.ts'
import { hz } from '../core/gait.ts'

export type Shape = { smile: number; knit: number; lift: number; widen: number }
export type Expression = Shape & { holdSeconds: number }
export type Display = {
  start: number
  rise: number
  sustain: number
  fall: number
  from: Shape
  to: Shape
}

const rest: Shape = { smile: 0, knit: 0, lift: 0, widen: 0 }
const keys = ['smile', 'knit', 'lift', 'widen'] as const
const valid = (p: Shape) =>
  !!p && keys.every((k) => Number.isFinite(p[k]) && p[k] >= 0 && p[k] <= 1)
export const finishFace = (a: Display) => a.start + a.rise + a.sustain + a.fall
export function validDisplay(a: Display, tick: number) {
  return (
    !!a &&
    valid(a.from) &&
    valid(a.to) &&
    [a.start, a.rise, a.sustain, a.fall].every(Number.isSafeInteger) &&
    a.start >= 0 &&
    a.start <= tick &&
    tick < finishFace(a) &&
    a.rise > 0 &&
    a.rise <= hz &&
    a.fall > 0 &&
    a.fall <= hz &&
    a.sustain >= 0 &&
    a.sustain <= 8 * hz
  )
}

export function faceAt(a: Display | undefined, tick: number): Shape {
  if (!a || tick < a.start || tick >= finishFace(a)) return { ...rest }
  const age = tick - a.start
  const up = ease(age / a.rise)
  const down = ease((finishFace(a) - tick) / a.fall)
  const p = { ...rest }
  for (const k of keys) p[k] = mix(a.from[k], a.to[k], up) * down
  return p
}

export function transition(
  previous: Display | undefined,
  tick: number,
  request: Expression,
): Display | null {
  if (
    !valid(request) ||
    !Number.isFinite(request.holdSeconds) ||
    request.holdSeconds < 0 ||
    request.holdSeconds > 8
  )
    return null
  // Brow shapes compete for the same range of motion. Preserve the
  // proportions of mixed requests without driving the mesh past its limit.
  const load = Math.max(1, request.knit + request.lift + request.widen)
  const to = {
    smile: request.smile,
    knit: request.knit / load,
    lift: request.lift / load,
    widen: request.widen / load,
  }
  const from = faceAt(previous, tick)
  const travel = Math.max(...keys.map((k) => Math.abs(to[k] - from[k])))
  const amount = Math.max(...keys.map((k) => to[k]))
  return {
    start: tick,
    from,
    to,
    rise: Math.round(hz * (0.18 + 0.33 * travel)),
    sustain: amount > 0 ? Math.round(hz * request.holdSeconds) : 0,
    fall: amount > 0 ? Math.round(hz * (0.31 + 0.31 * amount)) : 1,
  }
}
