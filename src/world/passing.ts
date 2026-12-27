// Short-horizon motor steering. The headless simulation uses a conservative
// estimate of which torsos are in sight. No routes, action labels or future
// positions of other walkers are consulted. Actual contacts remain in World.
import { scaleOf, measured } from '../core/body.ts'
import {
  angle,
  clamp,
  clearance,
  distance,
  segmentDistance,
  type Point,
  type Rect,
} from '../core/plan.ts'
import { speed, hz } from '../core/gait.ts'
import { navigationFor, obstacleAtStep, obstructs, throughWall } from './geometry.ts'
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
  const drop = scaleOf(p) === scaleOf(q) ? measured(p, 0.33) : measured(p, 1.55) - measured(q, 1.22)
  if (Math.abs(Math.atan2(drop, range) - p.gaze.pitch) > 0.49) return false
  if (!nav.clearPath(p, q) || throughWall(p, q, s)) return false
  const from = { x: p.x, y: measured(p, 1.55), z: p.z },
    to = { x: q.x, y: measured(q, 1.22), z: q.z }
  if (s.panels.some((panel) => !panel.open && obstructs(from, to, panel))) return false
  return !s.people.some(
    (b) =>
      b !== p &&
      b !== q &&
      distance(p, b) < range &&
      obstructs(from, to, {
        x: b.x,
        y: 0,
        z: b.z,
        width: measured(b, 0.45),
        depth: measured(b, 0.45),
        height: measured(b, 1.61),
      }),
  )
}

export const yielding = (s: State) => s.passing === 'yield' || s.passing === 'adaptive'

// Keep sight of the approaching walker through a short lateral or backward step.
// At the next corner ordinary forward travel resumes.
export function faceTraffic(s: State, p: Body) {
  const a = p.active,
    aside = a?.aside
  return s.passing === 'adaptive' && aside && a.path.some((v) => distance(v, aside.at) < 1e-6)
    ? aside.yaw
    : undefined
}

// When the first planned step fails at close quarters, look for the
// shoulder of the opening. Estimate the other walker only while visible.
// The same guard still checks every footfall for impact.
export function sidestep(s: State, p: Body, nav: Floor) {
  const a = p.active!
  if (
    a.command.action !== 'walk' ||
    a.command.trail ||
    !a.path.length ||
    distance(p, a.command.to) < 1
  )
    return false
  const nearby = s.people.filter((q) => q !== p && visible(s, p, q, nav))
  const q = nearby.find((b) => distance(b, p) < gap + 0.03)
  if (!q) return false
  const d = distance(p, q),
    dx = (q.x - p.x) / d,
    dz = (q.z - p.z) / d
  const goal = a.path.at(-1)!
  if (a.encounters) nav = navigationFor(s, a.encounters)
  for (const [right, back] of [
    [0.71, 0.19],
    [0.5, 0.15],
    [0.38, 0.26],
    [0.53, 0.61],
    [-0.71, 0.19],
    [-0.48, 0.19],
    [0.2, 0.65],
    [0, 0.59],
  ]) {
    const at = { x: p.x - dx * back - dz * right, z: p.z - dz * back + dx * right }
    if (!nav.clearPath(p, at) || nearby.some((b) => segmentDistance(p, at, b) < gap)) continue
    const path = nav.route(at, goal, nearby) ?? nav.route(at, goal)
    if (!path) continue
    a.path = [at, ...path]
    a.blocked = 0
    a.aside = { at, yaw: Math.atan2(dx, dz) }
    a.laneUntil = s.tick + Math.round((distance(p, at) / 0.59 + 0.26) * hz)
    delete a.steering
    return true
  }
  return false
}

// Select a standing space from the same frontage once the intended spot
// is visibly occupied. A precise untargeted displacement cannot move its goal.
function beside(p: Body, goal: Point, facing: number, others: Walker[], nav: Floor, sweep = false) {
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
    if (sweep && others.some((q) => segmentDistance(p, candidate, q) < gap)) continue
    const cost = distance(p, candidate) + Math.abs(f) * 0.45
    if (cost < best) {
      best = cost
      found = candidate
    }
  }
  if (!found && sweep) {
    // A frontage may end in a wall. The near edge in the line of approach
    // is still a valid place to stop when the command permits it.
    const l = distance(p, goal)
    const k = Math.min(1, 0.82 / (l || 1))
    const near = { x: goal.x + (p.x - goal.x) * k, z: goal.z + (p.z - goal.z) * k }
    if (nav.clearPath(p, near) && !others.some((q) => segmentDistance(p, near, q) < gap))
      return near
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

// A standing person can block a bend as well as a straight path.
// Re-attach the goal to the static floor avoiding only what is in sight.
function detour(p: Body, nav: Floor, others: Walker[], tick: number, local = false) {
  const a = p.active!
  if (a.command.action !== 'walk' || a.command.trail) return false
  const still = others.filter((q) => Math.hypot(q.vx, q.vz) < 0.09)
  if (!still.some((q) => distance(p, q) < 1.75 && segmentDistance(p, a.path[0], q) < gap))
    return false
  const path = nav.route(p, a.path.at(-1)!, still)
  if (!path) return false
  // Treat someone standing in a passage as a temporary obstacle. Avoid
  // committing to a long trip around a wall on one stationary glimpse.
  if (local && remaining(p, path) > remaining(p, a.path) + 1.35) return false
  a.path = path
  a.laneUntil = tick + Math.ceil(1.55 * hz)
  delete a.steering
  return true
}

const regionLimit = 8
export function validEncounters(regions?: Rect[]) {
  return (
    regions === undefined ||
    (Array.isArray(regions) &&
      regions.length <= regionLimit &&
      regions.every(
        (r) =>
          r &&
          [r.left, r.right, r.far, r.near].every(Number.isFinite) &&
          r.left < r.right &&
          r.far < r.near,
      ))
  )
}

// A failed footfall gives the walker local evidence. Only remember the
// nearby part of the surface actually met on this walk. If it later moves,
// the old estimate stays put. No other gate, person or goal is queried.
export function aroundContact(s: State, p: Body, to: Point) {
  const a = p.active!
  if (a.command.action !== 'walk' || a.command.trail || !a.path.length) return false
  const obstacle = obstacleAtStep(s, p, to)
  if (!obstacle) return false
  const extent = Math.min(0.7, p.reach) + clearance
  const patch = {
    left: Math.max(obstacle.left, p.x - extent),
    right: Math.min(obstacle.right, p.x + extent),
    far: Math.max(obstacle.far, p.z - extent),
    near: Math.min(obstacle.near, p.z + extent),
  }
  const seen = (a.encounters ??= [])
  if (seen.length === regionLimit) return true
  seen.push(patch)
  const path = navigationFor(s, seen).route(p, a.path.at(-1)!)
  if (path) {
    a.path = path
    delete a.steering
    delete a.laneUntil
    delete a.aside
  }
  // If the remembered contacts seal the passage, wait for it to clear
  // until the ordinary blocked-walk timeout. Never step through the panel.
  return true
}

function remaining(p: Point, path: readonly Point[]) {
  let d = distance(p, path[0])
  for (let i = 1; i < path.length; i++) d += distance(path[i - 1], path[i])
  return d
}

// An attempted detour can keep the feet moving without closing the distance.
// Count only progress on this person's own remaining route, including bends.
export function stalled(tick: number, p: Body) {
  const a = p.active!
  if (!a.path.length) return false
  const length = remaining(p, a.path)
  if (!a.progress || length + 0.1 < a.progress.remaining) a.progress = { remaining: length, tick }
  return tick - a.progress.tick > 3.75 * hz
}

// A close encounter leaves too little distance for a diagonal approach.
// Measure clear space on the static floor. A person changing direction or
// a third arrival can still stop either walker on the very next step.
function shareNearby(
  s: State,
  p: Body,
  q: Walker,
  others: Walker[],
  nav: Floor,
  site: (forward: number, right: number) => Point,
  left: number,
  right: number,
) {
  const d = distance(p, q),
    dx = (q.x - p.x) / d,
    dz = (q.z - p.z) / d
  const a = p.active!
  const yaw = Math.atan2(dx, dz)
  const busy = (from: Point, to: Point) =>
    others.some((r) => r !== q && segmentDistance(from, to, r) < gap)
  if (left + right < 0.7) {
    // Single file. Estimate which end affords a shorter retreat.
    // Only the current walker checks other visible bodies at their end.
    // Resolve a true tie with the same axis convention as a longer approach.
    function bay(t: number, dir: number) {
      for (const back of [0, 0.1, 0.2, 0.32, 0.45, 0.58]) {
        const m = site(t + back * dir, 0)
        if (!nav.clearPath(site(t, 0), m)) break
        for (const side of [0.85, -0.85]) {
          const at = site(t + back * dir, side)
          if (!nav.clearPath(m, at)) continue
          if (t === 0 && (busy(p, m) || busy(m, at))) continue
          return { back, m, at }
        }
      }
    }
    const own = bay(0, -1),
      other = bay(d, 1)
    if (!own && !other) return false
    const prefer = Math.abs(dx) > Math.abs(dz) ? dx : dz
    if (!own || (other && (other.back < own.back || (other.back === own.back && prefer < 0)))) {
      a.laneUntil = s.tick + Math.round(Math.max(0.35, 1.75 - d / speed) * hz)
      return true
    }
    const path = nav.route(own.at, a.path.at(-1)!)
    if (!path) return false
    a.path = [...(own.back ? [own.m] : []), own.at, ...path]
    a.laneUntil = s.tick + Math.round((1.97 + own.back / 0.71) * hz)
    a.aside = { at: own.at, yaw }
    return true
  }
  // Enough width for two. Move across before stepping forward.
  if (Math.min(left, right) > 0.75) return false
  const side = (right - left) / 2 + Math.min(0.44, (left + right) * 0.5 - 0.01)
  const at = site(0, side),
    end = site(d, side)
  if (!nav.clearPath(p, at) || !nav.clearPath(at, end) || busy(p, at) || busy(at, end)) return false
  const path = nav.route(end, a.path.at(-1)!)
  if (!path) return false
  const opposite = side + left - right
  a.path = [at, end, ...path]
  a.aside = { at, yaw }
  a.laneUntil =
    s.tick + Math.ceil((Math.max(Math.abs(opposite), Math.abs(side)) / 0.57 + 0.25) * hz)
  return true
}

// Try to stay to one side of a visible oncoming person, especially when a
// short steering correction would run into a doorpost. Sample contiguous
// space at shoulder width relative to the two walkers, never the other's path.
function share(s: State, p: Body, q: Walker, nav: Floor, others: Walker[]) {
  const a = p.active!
  if (a.command.action !== 'walk' || a.command.trail) return false
  const d = distance(p, q)
  const close = s.passing === 'adaptive' && d < 1.5 && distance(p, a.path.at(-1)!) > d + 0.14
  if ((!close && d < 1.5) || d > 2.95) return false
  const dx = (q.x - p.x) / d,
    dz = (q.z - p.z) / d
  if (q.vx * dx + q.vz * dz > (close ? 0.012 : -0.28)) return false
  const goal = close && distance(p, a.path[0]) < d * 0.5 ? (a.path[1] ?? a.path[0]) : a.path[0],
    length = distance(p, goal)
  if (length < d * 0.45 || ((goal.x - p.x) * dx + (goal.z - p.z) * dz) / length < 0.79) return false
  const site = (along: number, lateral: number) => ({
    x: p.x + dx * along - dz * lateral,
    z: p.z + dz * along + dx * lateral,
  })
  const half = Math.min(d * 0.22, 0.41)
  const entry = (lateral: number) => site(d / 2 - half, lateral)
  const exit = (lateral: number) => site(d / 2 + half, lateral)
  const extent = (sign: number) => {
    let w = 0
    while (w < 1.0 && nav.clearPath(entry(sign * (w + 0.035)), exit(sign * (w + 0.035)))) w += 0.035
    return w
  }
  const left = extent(-1),
    right = extent(1)
  if (close) return shareNearby(s, p, q, others, nav, site, left, right)
  if (left + right < 0.7) {
    // One lane only. The person already nearer the constriction goes first.
    // With a symmetric approach the shared floor axes break the exact tie.
    const narrow = (along: number) => [0.4, -0.4].every((off) => !nav.walkable(site(along, off)))
    let first = d,
      last = 0
    for (let i = 0; i <= 24; i++) {
      const v = (d * i) / 24
      if (narrow(v)) {
        first = Math.min(v, first)
        last = Math.max(v, last)
      }
    }
    if (last <= first) return false
    const bias = Math.abs(dx) > Math.abs(dz) ? dx : dz
    if (first + last + 0.19 * bias < d) {
      a.laneUntil = s.tick + Math.ceil(((d - 0.18) / speed) * hz)
      return true
    }
    const forward = Math.min(0.46, first - 0.24)
    for (const side of [0.92, -0.92]) {
      const at = site(forward, side)
      if (!nav.clearPath(p, at)) continue
      const path = nav.route(at, a.path.at(-1)!)
      if (!path) continue
      a.path = [at, ...path]
      a.laneUntil = s.tick + Math.ceil(((d - forward + 0.16) / speed) * hz)
      a.aside = { at, yaw: Math.atan2(dx, dz) }
      return true
    }
    return false
  }
  if (Math.min(left, right) > 0.75) return false
  const side = (right - left) / 2 + Math.min(0.44, (left + right) * 0.5 - 0.01)
  const start = entry(side),
    end = exit(side)
  if (!nav.clearPath(p, start) || !nav.clearPath(start, end)) return false
  const path = nav.route(end, a.path.at(-1)!)
  if (!path) return false
  a.path = [start, end, ...path]
  a.laneUntil = s.tick + Math.ceil(((distance(p, start) + distance(start, end)) / speed) * hz) + 32
  delete a.steering
  return true
}

export function anticipate(s: State, p: Body, nav: Floor) {
  const a = p.active!
  if (!a.path.length || a.command.action !== 'walk') return
  if (a.laneUntil) {
    if (!a.blocked && s.tick < a.laneUntil) {
      if (a.aside && distance(a.aside.at, p) < 1e-5 && distance(a.path[0], p) > 1e-5)
        return { until: a.laneUntil, yaw: a.aside.yaw, pace: 0 }
      return
    }
    delete a.aside
    delete a.laneUntil
  }
  if (a.blocked) return // resolve an actual obstruction by contact
  if (a.steering && s.tick < a.steering.until && distance(p, a.path[0]) > 0.14) return a.steering
  delete a.steering
  const others: Walker[] = []
  for (const q of s.people) {
    if (q === p || !visible(s, p, q, nav)) continue
    const v = q.motion * speed
    others.push({
      x: q.x,
      z: q.z,
      vx: q.velocity?.x ?? Math.sin(q.yaw) * v,
      vz: q.velocity?.z ?? Math.cos(q.yaw) * v,
    })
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
    const spot = beside(p, to, facing, others, nav, yielding(s))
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
  if (yielding(s) && threats.some((q) => share(s, p, q, nav, others))) return
  if (yielding(s) && detour(p, nav, others, s.tick, s.passing === 'adaptive')) return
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
