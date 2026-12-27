import { approach, directStep, type Move } from '../world/sequence.ts'
import { bearingTo, inFront } from '../world/geometry.ts'
import type { Command, Hand, Manipulation } from '../world/types.ts'
import type { Projections, UV } from './projection.ts'
import { actions } from './adapter.ts'
import type { Run } from './run.ts'
import type { World } from '../world/world.ts'

type Aim = { frame: number; uv: UV } | { offset: [number, number, number] }
export type HandRequest = { hand: Hand } & (
  | { action: Exclude<Manipulation['action'], 'slide' | 'write' | 'offer'> }
  | { action: 'offer'; holdTicks?: number }
  | { action: 'slide'; shift: [number, number] }
  | { action: 'write'; text: string; size: number }
)
export type Request =
  | { action: 'step'; left: number; forward: number }
  | {
      action: 'strike'
      side: Hand
      limb: 'hand' | 'foot'
      power: number
      frame: number
      uv: UV
    }
  | (HandRequest & Aim)
  | { action: 'point'; hand: Hand; ticks: number }
  | ({ action: 'point'; hand: Hand; ticks: number } & Aim)
  | ({ action: 'walk' | 'look' } & Aim)
  | { action: 'sit'; frame: number; uv: UV }
  | { action: 'approach'; frame: number; uv: UV; shortOf: number }
  | Exclude<Command, Manipulation | { action: 'sit' | 'walk' | 'unsupported' | 'point' | 'strike' }>

// Bind an actor once. No world-space hit, borrowed frame, object identifier,
// action result or physics failure is returned to the requester.
export function controls(run: Run, depth: Projections, id: string) {
  const seat = run.world.state.people.indexOf(run.world.body(id))
  // The planner can resolve an aim to metres. Keep it inside the simulator.
  const { attempt, cancel, interrupt, resume } = motor(run.world, depth, id, {
    has: (frame) =>
      run.moments.some((m) =>
        m.witnesses.some(
          (w) => w.seat === seat && w.selected.images.some((i) => i.frame === frame),
        ),
      ),
  })
  return {
    attempt,
    cancel,
    interrupt,
    resume,
    input: () => run.input(id),
    inspect: () => {
      run.channel(id).inspect = true
    },
  }
}

// Human and model control both use this adapter. A supplied frame must
// belong to this actor. Only the simulator decides what makes contact.
export function motor(
  world: World,
  depth: Projections,
  id: string,
  supplied: Pick<ReadonlySet<number>, 'has'>,
) {
  const p = world.body(id)
  function pointAt(request: Aim) {
    if ('frame' in request)
      return supplied.has(request.frame) ? depth.at(id, request.frame, request.uv) : null
    // Blind attempts use left, height above floor and forward in metres.
    if (
      !Array.isArray(request.offset) ||
      request.offset.length !== 3 ||
      !request.offset.every(Number.isFinite)
    )
      return null
    return inFront(p, ...request.offset)
  }
  const stance = (
    request: Extract<Request, { action: 'approach' }>,
    point: { x: number; z: number },
  ) => depth.stance(id, request.frame, p, point, request.shortOf)
  function resolve(request: Request): Command | null {
    if (!request || typeof request.action !== 'string' || !request.action.trim()) return null
    if (request.action === 'release' || request.action === 'strike') {
      if (!world.state.dynamics || 'offset' in request || 'toward' in request || 'at' in request)
        return null
      const { action, side, power } = request
      if (action === 'release')
        return 'frame' in request || 'uv' in request ? null : { action, side, power }
      if (!('frame' in request)) return null
      const toward = pointAt(request)
      return toward ? { action, side, power, limb: request.limb, toward } : null
    }
    if (request.action === 'step')
      return 'frame' in request || 'offset' in request || 'uv' in request
        ? null
        : directStep(p, request.left, request.forward)
    if (request.action === 'switch') {
      if ('frame' in request || 'offset' in request || 'uv' in request) return null
      return { action: 'switch', hand: request.hand }
    }
    if (
      request.action !== 'approach' &&
      request.action !== 'write' &&
      request.action !== 'slide' &&
      request.action !== 'sit' &&
      request.action !== 'stand' &&
      !actions.includes(request.action)
    )
      return { action: 'unsupported', capability: request.action }
    if ('frame' in request || 'offset' in request) {
      const point = pointAt(request)
      if (!point) return null
      const { x, z } = point
      if (request.action === 'approach') {
        const { gap, facing } = stance(request, point)
        return approach(p, point, gap, facing)
      }
      if (request.action === 'sit') return { action: 'sit', at: point }
      if (request.action === 'walk') return { action: 'walk', to: { x, z } }
      if (request.action === 'look') return { action: 'look', gaze: bearingTo(p, point) }
      if (request.action === 'point')
        return {
          action: 'point',
          hand: request.hand,
          ticks: request.ticks,
          toward: point,
        }
      if (request.action === 'write')
        return {
          action: 'write',
          at: point,
          hand: request.hand,
          text: request.text,
          size: request.size,
        }
      if (request.action === 'slide') {
        if (
          !Array.isArray(request.shift) ||
          request.shift.length !== 2 ||
          !request.shift.every(Number.isFinite)
        )
          return null
        const dest = inFront(p, request.shift[0], 0, request.shift[1])
        return {
          action: 'slide',
          hand: request.hand,
          at: point,
          delta: { x: dest.x - p.x, z: dest.z - p.z },
        }
      }
      if (request.action === 'offer' && request.holdTicks !== undefined)
        return {
          action: 'offer',
          hand: request.hand,
          at: point,
          holdTicks: request.holdTicks,
        }
      if ('hand' in request) return { action: request.action, hand: request.hand, at: point }
      return null
    }
    switch (request.action) {
      case 'point':
        // The original non-targeted gesture is archived byte for byte.
        return { action: 'point', ticks: request.ticks, hand: request.hand }
      case 'stand':
        return { action: 'stand' }
      case 'look':
      case 'turn':
      case 'wait':
      case 'speak':
      case 'bow':
        return request
      default:
        return null
    }
  }
  return {
    // Only the local controller sees the resolved aim. Defer the relative
    // part of a gesture or displacement in a compound request.
    plan(request: Request): Move | null {
      if (request.action === 'step')
        return resolve(request)
          ? {
              action: 'walk',
              offset: [request.left, 0, request.forward],
              holdFacing: true,
            }
          : null
      if ('frame' in request) {
        const point = pointAt(request)
        if (!point) return null
        if (request.action === 'look') return { action: 'look', toward: point }
        if (request.action === 'approach')
          return { action: 'walk', toward: point, ...stance(request, point) }
        if (request.action === 'slide')
          return {
            action: 'slide',
            at: point,
            hand: request.hand,
            shift: request.shift,
          }
      }
      if ('offset' in request) {
        if (request.action === 'walk') return { action: 'walk', offset: request.offset }
        if (request.action === 'offer' && request.holdTicks !== undefined)
          return {
            action: 'offer',
            offset: request.offset,
            hand: request.hand,
            holdTicks: request.holdTicks,
          }
      }
      return resolve(request)
    },
    attempt: (...requests: Request[]) => {
      const commands = requests.map(resolve)
      return commands.every((c) => c !== null) && world.enqueue(id, ...commands)
    },
    // The caller has already authorized this single action. A concurrent
    // glance must never cancel the actor's walk or duplicate a contact.
    coordinate: (request: Request) => {
      if (request.action === 'look' && p.active && p.active.command.action !== 'look') {
        const target = 'gaze' in request ? request.gaze : pointAt(request)
        return !!target && world.fixate(id, target)
      }
      const command = resolve(request)
      if (!command || !world.enqueue(id, command)) return false
      if (command.action === 'point' && command.toward)
        world.fixate(id, command.toward, command.ticks)
      if (command.action === 'strike') world.fixate(id, command.toward, 55)
      if ('at' in command && command.action !== 'sit') world.aimHand(id, command)
      return true
    },
    cancel: () => world.cancel(id),
    interrupt: (reason: string) => world.interrupt(id, reason),
    resume: () => world.resume(id),
  }
}
