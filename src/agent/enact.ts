// Use one actuator for the operator and a resident repeating a demonstration.
// Only the operator can interrupt an earlier action. Residents wait for it.
import { measured } from '../core/body.ts'
import type { Aimed, Movement } from '../content/lesson.ts'
import { motor, type Request } from '../perception/actions.ts'
import { Projections, type UV } from '../perception/projection.ts'
import type { Profile } from '../perception/run.ts'
import { held } from '../world/geometry.ts'
import type { Body } from '../world/types.ts'
import type { World } from '../world/world.ts'

const empty = new Projections()
// Validate the next movement before retiring the previous one. Requesting
// a look during a walk uses the concurrent gaze channel and preserves feet.
function move(world: World, p: Body, request: Request, depth = empty, frame?: number) {
  const old = p.queue.length
  const control = motor(world, depth, p.id, new Set(frame === undefined ? [] : [frame]))
  if (!control.coordinate(request)) return false
  if (p.queue.length > old) {
    world.replaceEarlier(p.id, old)
    if (
      !('hand' in request) &&
      request.action !== 'look' &&
      request.action !== 'step' &&
      request.action !== 'strike'
    )
      world.releaseGaze(p.id)
  }
  return true
}

export function aim(
  world: World,
  p: Body,
  depth: Projections,
  frame: number,
  uv: UV,
  request: Aimed,
) {
  if (request.action === 'point')
    return move(
      world,
      p,
      { action: 'point', uv, frame, ticks: 96, hand: request.hand },
      depth,
      frame,
    )
  return move(world, p, { ...request, uv, frame }, depth, frame)
}
export function enact(
  world: World,
  p: Body,
  known: NonNullable<Profile['destinations']>,
  input: Movement | { action: 'stop' },
) {
  const { id } = p

  switch (input.action) {
    case 'stop':
      world.cancel(id)
      return true
    case 'speak':
      return (
        input.speech.text.trim().length > 0 &&
        input.speech.text.length <= 220 &&
        world.say(id, input.speech)
      )
    case 'smile':
      return world.express(id, { smile: 0.6, knit: 0, lift: 0.12, widen: 0, holdSeconds: 1.4 })
    case 'nod':
    case 'shake':
      return world.gesture(id, {
        axis: input.action === 'nod' ? 'pitch' : 'yaw',
        degrees: 10,
        cycles: 2,
      })
    case 'release':
      return move(world, p, input)
    case 'switch': {
      const other = input.hand === 'left' ? 'right' : 'left'
      const hand = held(world.state, p, input.hand) ? input.hand : other
      return move(world, p, { action: 'switch', hand })
    }
    case 'offer':
      return move(world, p, {
        action: 'offer',
        hand: input.hand,
        offset: [
          measured(p, input.hand === 'right' ? -0.12 : 0.12),
          measured(p, 1.22),
          measured(p, 0.46),
        ],
        holdTicks: 480,
      })
    case 'wait':
      return move(world, p, { action: 'wait', ticks: 120 })
    case 'stand':
      return move(world, p, { action: 'stand' })
    case 'bow':
      return move(world, p, { action: 'bow', lowerEyes: true })
    case 'look':
      return move(world, p, { action: 'look', gaze: { yaw: input.yaw, pitch: input.pitch } })
    case 'turn':
      return move(world, p, { action: 'turn', yaw: p.yaw + input.by })
    case 'step':
      return move(world, p, input)
    case 'walk': {
      if (!Object.hasOwn(known, input.place)) return false
      const { x, z, yaw, pitch } = known[input.place]
      const old = p.queue.length
      if (
        !world.enqueue(id, {
          action: 'walk',
          to: { x, z },
          facing: yaw,
          pitch,
          allowNear: true,
        })
      )
        return false
      world.replaceEarlier(id, old)
      world.releaseGaze(id)
      return true
    }
  }
}
