import type { Pursuit } from '../perception/pursuit.ts'
import type { UV } from '../perception/projection.ts'
import { correctable, suggest } from '../world/correction.ts'
import { contactTick } from '../world/types.ts'
import { validGap } from '../world/follow.ts'
import type { Body } from '../world/types.ts'
import type { World } from '../world/world.ts'

export function beginFollowing(
  world: World,
  p: Body,
  tracker: Pursuit | undefined,
  frame: number,
  uv: UV,
  gap: number,
) {
  if (!tracker || !validGap(gap) || p.support || p.bend || p.recovery?.bend) return false
  // A late reply needs an unbroken chain from its leased exposure.
  const gaze = tracker.follow(frame, uv, world.state.tick, true)
  if (!gaze) return false
  const { target, ticks, velocity } = gaze
  const command = {
    action: 'walk' as const,
    to: { x: target.x, z: target.z },
    trail: [],
    follow: gap,
  }
  if (!world.enqueue(p.id, command)) return false
  return world.fixate(p.id, target, ticks, velocity, true)
}

// Only a freely chosen single reach or acceptance can use the selected
// pixel for guidance. A distinct target never adds a grasp by itself.
export function guideHand(p: Body, tracker: Pursuit, tick: number, frame: number, uv: UV) {
  const c = p.queue[0]
  if (!c || 'order' in c || (c.action !== 'reach' && c.action !== 'accept')) return false
  if (!tracker.guide(frame, uv, tick, c.at)) return false
  const at = p.fixation?.target
  if (p.fixation && at && !('yaw' in at) && at.x === c.at.x && at.y === c.at.y && at.z === c.at.z)
    p.fixation.hand = c.hand
  return true
}

export function refineHand(p: Body, tracker: Pursuit, tick: number) {
  const a = p.active
  if (!a || !correctable(a) || !tracker.reaching) {
    tracker.stop()
    return false
  }
  const aim = tracker.advance()
  if (!aim || !('at' in a.command)) return false
  const closing = tick - a.start > 0.6 * contactTick
  // The fingers and sleeve enter the patch near closure. Require evidence of
  // displacement before then and keep the original aim through small jitter.
  if (!a.correction) {
    if (closing) {
      tracker.stop()
      return false
    }
    // The first samples arrive before the actor's fingers can enter
    // the view. Require more displacement later to rule out self-motion.
    const threshold = tick - a.start <= 20 ? 0.011 : 0.026
    const origin = a.command.at
    if (
      Math.hypot(aim.target.x - origin.x, aim.target.y - origin.y, aim.target.z - origin.z) <
      threshold
    )
      return false
  }
  // Lead only to the next expected sample. A dim or obscured detail
  // leaves the previous motor target in force until contact or withdrawal.
  const dt = Math.min(5, a.start + contactTick - tick)
  const at = {
    x: aim.target.x + aim.velocity.x * dt,
    y: aim.target.y + aim.velocity.y * dt,
    z: aim.target.z + aim.velocity.z * dt,
  }
  // The fingers start covering the detail as the arm decelerates.
  // Reserve less room for a new direction near closure. Keep going to
  // the prior point if the new match demands a sudden swerve.
  const previous = a.correction?.goal
  const left = a.start + contactTick - tick
  if (
    (closing &&
      previous &&
      Math.hypot(at.x - previous.x, at.y - previous.y, at.z - previous.z) >
        0.00009 * left * left) ||
    !suggest(a, tick, at)
  ) {
    tracker.stop()
    return false
  }
  if (p.fixation?.hand && !('yaw' in p.fixation.target)) p.fixation.target = { ...aim.target }
  return true
}

// Use the current view only after an actual new exposure. A new walk,
// deliberate gaze or a blocked step retires the visual pursuit.
export function renew(world: World, p: Body, tracker: Pursuit) {
  if (
    tracker.walking &&
    !(p.active?.command.action === 'walk' && p.active.command.follow !== undefined)
  ) {
    tracker.stop(!tracker.expired(world.state.tick))
    if (p.fixation?.motion?.walking) world.releaseGaze(p.id)
    return false
  }
  const aim = tracker.advance()
  if (!aim) return false
  return world.fixate(p.id, aim.target, aim.ticks, aim.velocity, tracker.walking)
}
