import { clamp, ease } from '../core/plan.ts'
import type { Body, XYZ } from './types.ts'

// Measured in ticks of the body clock. This response has no action
// target and commits no outcome. Contact is still resolved by the solver.
export type Brace = { age: number; side: -1 | 0 | 1; effort: number; lean: boolean }
export function validBrace(q: Brace) {
  return (
    !!q &&
    Number.isSafeInteger(q.age) &&
    q.age >= -7 &&
    q.age < 59 &&
    (q.side === 1 || q.side === -1 || q.side === 0) &&
    Number.isFinite(q.effort) &&
    q.effort >= 0.35 &&
    q.effort <= 1 &&
    typeof q.lean === 'boolean'
  )
}

function free(p: Body) {
  const c = p.active?.command.action
  return (
    !p.bend &&
    !p.recovery &&
    !p.support &&
    (!c || ['wait', 'walk', 'look', 'turn', 'speak'].includes(c))
  )
}
export function recoil(p: Body, effort: number, seen?: XYZ) {
  if (p.brace || !Number.isFinite(effort)) return false
  // Direction only comes from the observer's view. A pressure transient
  // can make a person blink and tuck without knowing what caused it.
  const lateral = seen ? (seen.x - p.x) * Math.cos(p.yaw) - (seen.z - p.z) * Math.sin(p.yaw) : 0
  p.brace = {
    age: seen ? -7 : -4,
    side: seen ? (lateral >= 0 ? 1 : -1) : 0,
    effort: clamp(effort, 0.35, 1),
    lean: free(p),
  }
  return true
}

export function advanceBrace(p: Body) {
  if (p.brace && ++p.brace.age >= 59) delete p.brace
}

type Support = Pick<Body, 'brace' | 'bend' | 'support'>
export function protection(p: Support) {
  const q = p.brace
  if (!q || q.age <= 0 || q.age >= 41) return
  const { age: t, side, effort } = q
  const lift = ease(t / 9) * ease((41 - t) / 26) * effort
  const lean = q.lean
    ? lift * (1 - ease((p.bend ?? 0) / 0.07)) * (1 - ease((p.support?.descent ?? 0) / 14))
    : 0
  // Pre-tilt, upper back and neck have independent rotation magnitudes.
  // A constrained trunk can still blink and turn the face away.
  return {
    blink: ease(t / 3) * ease((14 - t) / 7),
    back: lean * 0.264,
    roll: lean * side * 0.373,
    duck: lift * 0.26,
    turn: -lift * side * 0.39,
    tip: lift * side * 0.265,
  }
}
