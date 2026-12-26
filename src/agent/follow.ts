import type { Pursuit } from '../perception/pursuit.ts'
import type { UV } from '../perception/projection.ts'
import { align } from '../world/alongside.ts'
import { steer } from '../core/motor.ts'
import { correctable, handDrive } from '../world/correction.ts'
import { validGap } from '../world/follow.ts'
import type { Body } from '../world/types.ts'
import type { World } from '../world/world.ts'

export function beginFollowing(
  world: World,
  p: Body,
  tracker: Pursuit | undefined,
  frame: number,
  uv: UV,
  requested: number | 'beside',
  alongside = requested === 'beside',
) {
  const gap = requested === 'beside' ? 1.08 : requested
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
    ...(alongside ? { alongside: true as const } : {}),
  }
  if (!world.enqueue(p.id, command)) return false
  return world.fixate(p.id, target, ticks, velocity, true)
}

// Only a freely chosen single reach or acceptance can use the selected
// pixel for guidance. A distinct target never adds a grasp by itself.
export function guideHand(p: Body, tracker: Pursuit, tick: number, frame: number, uv: UV) {
  const c = p.queue[0]
  if (!c || 'order' in c || (c.action !== 'reach' && c.action !== 'accept')) return false
  if (!tracker.guide(frame, uv, tick, c.at, handDrive.duration)) return false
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
  const motion = steer(a, a.command.at, tick, aim, handDrive)
  if (motion === 'stop') tracker.stop()
  if (motion !== 'adjust') return false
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
  const a = p.active
  if (a?.command.action === 'walk' && a.command.alongside) {
    const alignment = align(
      p,
      aim.target,
      aim.velocity,
      (mid, to) => tracker.room(p, mid) && tracker.room(mid, to),
      a.alignment,
    )
    if (alignment) a.alignment = alignment
  }
  return world.fixate(p.id, aim.target, aim.ticks, aim.velocity, tracker.walking)
}
