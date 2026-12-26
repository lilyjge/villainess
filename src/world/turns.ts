import type { Body, Voice } from './types.ts'
import type { Channel } from './masking.ts'

// Local acoustic energy. No text, identity, future word or end-of-line
// information. Require a stronger signal from a voice outside frontal space.
export function hearFloor(p: Body, tick: number, voices: readonly Channel[]) {
  if (voices.some((v) => v.level + 3 * Math.cos(v.bearing) >= 47)) p.heardThrough = tick
  else if (p.heardThrough !== undefined && tick - p.heardThrough >= 20) delete p.heardThrough
}

export type Prepared = { request: number; voice: Voice }

// A brief pause after local sound. Vary the timing with this speaker's
// own articulation history and preparation, never another person's slot.
function gap(p: Body, intent: Prepared) {
  return 9 + ((7 * intent.request + intent.voice.text.length + (p.speechFrom ?? 0)) % 11)
}
export const patience = 180
export function canStart(p: Body, tick: number, intent: Prepared) {
  return (
    intent.voice.volume !== 'normal' ||
    p.heardThrough === undefined ||
    tick - p.heardThrough >= gap(p, intent) ||
    tick - intent.request >= patience
  )
}

export function validTiming(p: Body, tick: number, enabled = false) {
  const heard = p.heardThrough
  if (
    heard !== undefined &&
    (!enabled || !Number.isSafeInteger(heard) || heard < 1 || heard > tick || tick - heard >= 20)
  )
    return false
  const plan = p.prepared
  if (plan === undefined) return true
  return !!(
    enabled &&
    plan &&
    !p.utterance &&
    Number.isSafeInteger(plan.request) &&
    plan.request >= 0 &&
    plan.request <= tick &&
    plan.voice?.volume === 'normal' &&
    typeof plan.voice.text === 'string' &&
    plan.voice.text.trim() &&
    !canStart(p, tick, plan)
  )
}
