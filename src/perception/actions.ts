import { angle, distance } from '../core/plan.ts'
import { inFront } from '../world/geometry.ts'
import type { Command, Hand, Manipulation } from '../world/types.ts'
import type { Projections, UV } from './projection.ts'
import { actions } from './adapter.ts'
import type { Run } from './run.ts'

type Aim = { frame: number; uv: UV } | { offset: [number, number, number] }
export type Request =
  | ({ action: Manipulation['action']; hand: Hand } & Aim)
  | ({ action: 'walk' | 'look' } & Aim)
  | { action: 'approach'; frame: number; uv: UV; shortOf: number }
  | Exclude<Command, Manipulation | { action: 'walk' | 'unsupported' }>

// Bind an actor once. No world-space hit, borrowed frame, object identifier,
// action result or physics failure is returned to the requester.
export function controls(run: Run, depth: Projections, id: string) {
  const { world } = run
  const p = world.body(id)
  const supplied = run.channel(id).supplied
  function resolve(request: Request): Command | null {
    if (!request || typeof request.action !== 'string' || !request.action.trim()) return null
    if (request.action !== 'approach' && !actions.includes(request.action))
      return { action: 'unsupported', capability: request.action }
    if ('frame' in request || 'offset' in request) {
      let point
      if ('frame' in request) {
        if (!supplied.has(request.frame)) return null
        point = depth.at(id, request.frame, request.uv)
      } else {
        // A blind attempt uses a body-relative offset in metres, ordered
        // left, height above floor and forward. It gets the same contact checks.
        if (
          !Array.isArray(request.offset) ||
          request.offset.length !== 3 ||
          !request.offset.every(Number.isFinite)
        )
          return null
        point = inFront(p, ...request.offset)
      }
      if (!point) return null
      const { x, y, z } = point
      if (request.action === 'approach') {
        const r = distance(p, point)
        const gap = request.shortOf
        if (!Number.isFinite(gap) || gap < 0.4 || gap > 3 || r < 0.01) return null
        // Stop short of the observed surface. This point does not follow
        // anything moving in the scene, even during a long inference call.
        const scale = Math.max(0, 1 - gap / r)
        return {
          action: 'walk',
          to: { x: p.x + (x - p.x) * scale, z: p.z + (z - p.z) * scale },
          facing: Math.atan2(x - p.x, z - p.z),
          pitch: Math.atan2(1.596 - y, Math.min(r, gap)),
        }
      }
      if (request.action === 'walk') return { action: 'walk', to: { x, z } }
      if (request.action === 'look')
        return {
          action: 'look',
          gaze: {
            yaw: angle(Math.atan2(x - p.x, z - p.z) - p.yaw),
            pitch: Math.atan2(1.596 - y, distance(p, point)),
          },
        }
      if ('hand' in request) return { action: request.action, hand: request.hand, at: point }
      return null
    }
    switch (request.action) {
      case 'look':
      case 'turn':
      case 'wait':
      case 'point':
      case 'speak':
      case 'bow':
        return request
      default:
        return null
    }
  }
  return {
    input: () => run.input(id),
    attempt: (...requests: Request[]) => {
      const commands = requests.map(resolve)
      return commands.every((c) => c !== null) && world.enqueue(id, ...commands)
    },
    cancel: () => world.cancel(id),
    interrupt: (reason: string) => world.interrupt(id, reason),
    resume: () => world.resume(id),
    inspect: () => {
      run.channel(id).inspect = true
    },
  }
}
