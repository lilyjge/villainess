// Short-horizon motor steering. The headless simulation uses a conservative
// estimate of which torsos are in sight. No routes, action labels or future
// positions of other walkers are consulted. Actual contacts remain in World.
import { angle, clamp, clearance, distance, type Point } from '../core/plan.ts'
import { speed } from '../core/gait.ts'
import { navigationFor, obstructs, throughWall } from './geometry.ts'
import type { Body, State } from './types.ts'

type Floor = ReturnType<typeof navigationFor>
type Walker = Point & { vx: number; vz: number }
const gap = clearance * 2
const preferred = gap + 0.26
const seconds = 1.4
const offsets = [0, -0.2, 0.2, -0.36, 0.36, -0.56, 0.56, -0.81, 0.81, -1.1, 1.1]

function visible(s: State, p: Body, q: Body, nav: Floor) {
  const range = distance(p, q)
  if (range > 2.95 || range < 0.01) return false
  const bearing = Math.atan2(q.x - p.x, q.z - p.z)
  if (Math.abs(angle(bearing - p.yaw - p.gaze.yaw)) > 0.71 + Math.atan2(0.19, range)) return false
  if (Math.abs(Math.atan2(0.33, range) - p.gaze.pitch) > 0.49) return false
  if (!nav.clearPath(p, q) || throughWall(p, q, s)) return false
  const from = { x: p.x, y: 1.55, z: p.z },
    to = { x: q.x, y: 1.22, z: q.z }
  if (s.panels.some((panel) => !panel.open && obstructs(from, to, panel))) return false
  return !s.people.some(
    (b) =>
      b !== p &&
      b !== q &&
      distance(p, b) < range &&
      obstructs(from, to, { x: b.x, y: 0, z: b.z, width: 0.45, depth: 0.45, height: 1.61 }),
  )
}

// Select a standing space from the same frontage once the intended spot
// is visibly occupied. A precise untargeted displacement cannot move its goal.
function beside(p: Body, goal: Point, facing: number, others: Walker[], nav: Floor) {
  const c = Math.cos(facing),
    d = Math.sin(facing)
  let best = Infinity,
    found: Point | undefined
  for (const [l, f] of [
    [-0.8, 0],
    [0.8, 0],
    [-0.56, -0.56],
    [0.56, -0.56],
    [0, -0.8],
    [0, 0.8],
    [-0.56, 0.56],
    [0.56, 0.56],
  ]) {
    const candidate = { x: goal.x + l * c + f * d, z: goal.z - l * d + f * c }
    if (!nav.clearPath(p, candidate) || others.some((q) => distance(q, candidate) < gap + 0.055))
      continue
    const cost = distance(p, candidate) + Math.abs(f) * 0.45
    if (cost < best) {
      best = cost
      found = candidate
    }
  }
  return found
}

function risk(p: Point, q: Walker, vx: number, vz: number, horizon: number) {
  const dx = q.x - p.x,
    dz = q.z - p.z
  const ux = vx - q.vx,
    uz = vz - q.vz
  const approach = dx * ux + dz * uz
  if (approach <= 0) return 0
  // Time of closest approach under constant velocity, bounded by the
  // short look ahead and our next turn.
  const t = clamp(approach / (ux * ux + uz * uz), 0, horizon)
  const sep = Math.hypot(dx - ux * t, dz - uz * t)
  if (sep >= preferred) return 0
  const danger = (preferred - sep) / (preferred - gap)
  return (danger * danger * 2.4 + (sep < gap ? 3 : 0)) / (0.5 + t)
}

export function anticipate(s: State, p: Body, nav: Floor) {
  const a = p.active!
  if (!a.path.length || a.command.action !== 'walk') return
  if (a.blocked) return // resolve an actual obstruction by contact
  if (a.steering && s.tick < a.steering.until && distance(p, a.path[0]) > 0.14) return a.steering
  delete a.steering
  const others: Walker[] = []
  for (const q of s.people) {
    if (q === p || !visible(s, p, q, nav)) continue
    const v = q.motion * speed
    others.push({ x: q.x, z: q.z, vx: Math.sin(q.yaw) * v, vz: Math.cos(q.yaw) * v })
  }
  if (!others.length) return
  const { to, facing } = a.command
  if (
    a.command.allowNear &&
    a.path.length === 1 &&
    facing !== undefined &&
    distance(p, to) < 1.85 &&
    distance(a.path[0], to) < 0.01 &&
    others.some((q) => distance(q, to) < gap && Math.hypot(q.vx, q.vz) < 0.12)
  ) {
    const spot = beside(p, to, facing, others, nav)
    if (spot) a.path[0] = spot
  }
  const goal = a.path[0],
    length = distance(p, goal)
  const yaw = Math.atan2(goal.x - p.x, goal.z - p.z)
  if (length < 0.27 || Math.abs(angle(yaw - p.yaw)) > 1.2) return
  const horizon = Math.min(seconds, length / speed)
  // In a crossing the walker with someone approaching from their
  // right tends to yield. Keep protecting the other side at close range.
  const side = (q: Walker) => q.vx * Math.cos(yaw) - q.vz * Math.sin(yaw)
  const directHazard = (q: Walker) =>
    risk(p, q, Math.sin(yaw) * speed, Math.cos(yaw) * speed, horizon)
  const threats = others.filter((q) => directHazard(q) > 0.4)
  const yieldToRight = threats.some((q) => side(q) > 0.62)
  const passingFirst =
    threats.length > 0 && threats.every((q) => side(q) < -0.62 && distance(p, q) > 1.06)
  const cost = (dx: number, dz: number, pace: number) =>
    others.reduce((n, q) => n + risk(p, q, dx * speed * pace, dz * speed * pace, horizon), 0)
  let best = cost(Math.sin(yaw), Math.cos(yaw), 1)
  if (best < 0.08 || passingFirst) return
  // Equal-cost head-on approaches favor each walker's own right.
  for (const offset of offsets) {
    const heading = yaw + offset
    const dx = Math.sin(heading),
      dz = Math.cos(heading)
    const limit = Math.min(0.6, length * 0.85)
    const ahead = { x: p.x + dx * limit, z: p.z + dz * limit }
    if (!nav.clearPath(p, ahead) || !nav.clearPath(ahead, goal)) continue
    for (const pace of [1, 0.57, 0.23]) {
      const effort =
        offset ** 2 * 2.5 +
        Math.abs(angle(heading - p.yaw)) * 0.52 +
        (1 - pace) ** 2 * (yieldToRight ? 0.62 : 4.8)
      if (effort >= best) continue
      const value = effort + cost(dx, dz, pace)
      if (value + 0.0001 < best) {
        best = value
        a.steering = {
          until:
            s.tick +
            Math.min(Math.ceil(length * 44), 32) +
            Math.floor(Math.abs(angle(heading - p.yaw)) * 10),
          yaw: heading,
          pace,
        }
      }
    }
  }
  return a.steering
}
