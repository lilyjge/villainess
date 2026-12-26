import type { Pursuit } from '../perception/pursuit.ts'
import type { UV } from '../perception/projection.ts'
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
