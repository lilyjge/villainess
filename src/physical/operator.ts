import { timing, exposed, type Senses } from './senses.ts'
import { add, hz, metres, mul, sub, xyz, yaw, type Side, type Vec } from './schema.ts'
import type { Request } from './skills.ts'
import type { PhysicalWorld } from './world.ts'
import type { Projections, UV } from '../perception/projection.ts'

export type Pixel = {
  kind: 'pixel'
  frame: number
  uv: UV
  side: Side
  offset: Vec
  high?: boolean
  duration: number
  fade?: number
}
export type Input = Request | Pixel
export type Access = ReturnType<typeof operator>

// Resolve a surface from the exposure exactly once. The optional offset is
// the operator's guess about where to put the wrist relative to that surface.
// No snapping to a centre, dynamic body lookup, reachability test or tracking.
export function target(
  w: PhysicalWorld,
  actor: number,
  pixel: Pixel,
  depth?: Pick<Projections, 'at'>,
): Request | null {
  if (w.fixture.people[actor]?.anatomy === 'adult') return null
  const { frame, uv, offset, side, fade, duration } = pixel
  if (
    !Number.isSafeInteger(frame) ||
    frame < 0 ||
    !exposed(actor, frame) ||
    w.tick - frame < timing.eye.delay ||
    w.tick - frame > 3 * hz ||
    !Array.isArray(offset) ||
    offset.length !== 3 ||
    !offset.every(Number.isFinite)
  )
    return null
  const point = depth?.at('p' + actor, frame, uv)
  if (!point) return null
  const r = w.rigs[actor],
    root = 'p' + actor + '_Hips'
  const [x, y, z, s] = w.orientation(root)
  const heading = Math.atan2(2 * (x * z + s * y), 1 - 2 * (x * x + y * y))
  const local = mul(yaw(sub([point.x, point.y, point.z], w.at(root)), -heading), 1 / r.scale)
  return {
    kind: 'reach',
    side,
    wrist: add(add(local, [0, metres.pelvis, 0]), offset),
    ...(pixel.high !== undefined ? { high: pixel.high } : {}),
    ...(fade !== undefined ? { fade } : {}),
    duration,
    source: 'pixel',
  }
}

// Give a decision procedure only these closures. Tickets count this
// operator's requests, never commands made by anyone else. The external
// harness owns the clock and the privileged command log.
export function operator(
  w: PhysicalWorld,
  senses: Senses,
  actor: number,
  depth?: Pick<Projections, 'at'>,
) {
  if (!w.rigs[actor]) throw Error('Missing operator')
  const tickets: number[] = []
  return Object.freeze({
    read: () => senses.read(actor),
    // The operator can discover its own local chain once, outside the
    // sensory clock. Return copies of static joint properties only. Do not
    // include the pelvis transform, the model's indices or another body.
    joints() {
      const { jnt_bodyid, body_pos } = w.model
      return structuredClone(
        w.rigs[actor].axes.map((a) => ({
          name: a.name,
          region: a.region,
          motion: a.motion,
          parent: a.parent,
          child: a.child,
          offset: xyz(body_pos, jnt_bodyid[a.j]),
          direction: a.direction,
          range: a.range,
          rest: a.rest,
          effort: a.effort,
          speed: a.speed,
        })),
      )
    },
    send(input: Input, delay = 0) {
      const resolved = input.kind === 'pixel' ? target(w, actor, input, depth) : input
      if (!resolved) {
        w.gaps.push('tick ' + w.tick + ' · missing personal exposure or surface')
        return null
      }
      const index = w.commands.length
      if (!w.request(actor, resolved, w.tick + delay)) return null
      return tickets.push(index) - 1
    },
    cancel(ticket: number) {
      return tickets[ticket] !== undefined && w.cancel(tickets[ticket])
    },
  })
}
