// Shared world space: metres, +Y up. The gallery looks down -Z toward the moon gate.
export type Point = { x: number; z: number }
export type Rect = { left: number; right: number; near: number; far: number }

export const hall = {
  wall: -2.55,
  rail: 2.6,
  bay: 2.75,
  front: 6.2,
  end: -4.8,
  arch: { x: 1.68, z: -10.7, radius: 1.43, center: 1.18 },
  bounds: { left: -6.1, right: 6.1, far: -14.5, near: 6.2 },
} as const
export const clearance = 0.325

const { wall, rail, end, bounds: b, arch } = hall
const extend = (r: Rect, d: number): Rect => ({
  left: r.left - d,
  right: r.right + d,
  far: r.far - d,
  near: r.near + d,
})
export const rect = (x: number, z: number, width: number, depth: number): Rect => ({
  left: x - width / 2,
  right: x + width / 2,
  near: z + depth / 2,
  far: z - depth / 2,
})

// The same placements drive the renderer. Leave space for the skirt at floor level.
export const architecture = {
  rooms: { left: b.left - 1, right: wall, far: end, near: b.near + 1 },
  garden: { left: rail - 0.12, right: b.right + 1, far: end, near: b.near + 1 },
  westWing: { left: b.left - 1, right: arch.x - 0.84, far: arch.z - 0.16, near: arch.z + 0.16 },
  eastWing: { left: arch.x + 0.84, right: b.right + 1, far: arch.z - 0.16, near: arch.z + 0.16 },
  westBed: rect(-4.9, -8.05, 2.45, 5),
  eastBed: rect(5.25, -7.55, 1.9, 6),
  plumBed: rect(-1.09, -10.1, 2.28, 0.93),
  peonyBed: rect(3.94, -10.04, 1.37, 1.02),
  westGrove: rect(-0.98, -13.32, 2.84, 2.27),
  eastGrove: rect(5.13, -13.32, 1.9, 2.27),
}
export const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z)
export const mix = (a: number, b: number, t: number) => a + (b - a) * t
export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
export const ease = (n: number) => {
  const x = clamp(n)
  return x * x * (3 - 2 * x)
}
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const inside = (p: Point, r: Rect) =>
  p.x >= r.left && p.x <= r.right && p.z >= r.far && p.z <= r.near
export function segmentDistance(a: Point, b: Point, q: Point) {
  const dx = b.x - a.x,
    dz = b.z - a.z
  const t = clamp(((q.x - a.x) * dx + (q.z - a.z) * dz) / (dx * dx + dz * dz || 1))
  return distance(q, { x: a.x + t * dx, z: a.z + t * dz })
}
// Exact 2D segment vs axis aligned boxes, including grazing the edge.
export function crosses(a: Point, b: Point, r: Rect): boolean {
  let lo = 0,
    hi = 1
  for (const axis of ['x', 'z'] as const) {
    const lower = axis === 'x' ? r.left : r.far,
      upper = axis === 'x' ? r.right : r.near
    const delta = b[axis] - a[axis]
    if (Math.abs(delta) < 1e-10) {
      if (a[axis] < lower || a[axis] > upper) return false
    } else {
      const x = (lower - a[axis]) / delta,
        y = (upper - a[axis]) / delta
      lo = Math.max(lo, Math.min(x, y))
      hi = Math.min(hi, Math.max(x, y))
      if (lo > hi) return false
    }
  }
  return true
}

// Build once for a measured floor plan. Moving bodies and sliding panels are
// tested along each step by the simulation, independently of this static map.
export function navigation(
  obstacles: Rect[],
  radius = clearance,
  bounds: Rect = hall.bounds,
  contacts: readonly Rect[] = [],
) {
  const limits = extend(bounds, -radius)
  if (
    !Object.values(limits).every(Number.isFinite) ||
    limits.right <= limits.left ||
    limits.near <= limits.far
  )
    throw Error('Invalid floor bounds')
  // Contact regions already include the clearance at the point of
  // impact. A low load can have a different margin from a tall wall.
  const solids = obstacles.map((r) => extend(r, radius)).concat(contacts)
  function walkable(p: Point): boolean {
    return inside(p, limits) && !solids.some((r) => inside(p, r))
  }

  const clearPath = (a: Point, b: Point) =>
    walkable(a) && walkable(b) && !solids.some((r) => crosses(a, b, r))

  function findCorners() {
    return solids
      .flatMap((r) => {
        const { left: L, right: R, far: F, near: N } = extend(r, 0.035)
        return [
          { x: L, z: F },
          { x: R, z: F },
          { x: L, z: N },
          { x: R, z: N },
        ]
      })
      .filter(walkable)
  }
  // Validation, playback and direct walks usually do not need a detour.
  // Compute only the rows actually visited in the graph, in original order.
  let corners: Point[] | undefined
  const links: number[][] = []

  // Shortest route through the gallery and around furniture. Attach query endpoints
  // to the small graph of visible obstacle corners without rebuilding the whole map.
  function route(a: Point, b: Point, around: readonly Point[] = []): Point[] | null {
    if (!walkable(a) || !walkable(b)) return null
    const gap = 2 * radius
    const free = (from: Point, to: Point) => !around.some((q) => segmentDistance(from, to, q) < gap)
    if (!free(a, a) || !free(b, b)) return null
    if (clearPath(a, b) && free(a, b)) return [{ ...b }]
    // Attach only the observed stationary discs for this query. The small
    // arc samples are outside contact, including the chord between neighbours.
    corners ??= findCorners()
    const n = corners.length
    const nodes = [...corners, a, b]
    for (const q of around) {
      for (let k = 0; k < 16; k++) {
        const r = (k * Math.PI) / 8
        const point = { x: q.x + Math.cos(r) * (gap + 0.072), z: q.z + Math.sin(r) * (gap + 0.072) }
        if (walkable(point) && free(point, point)) nodes.push(point)
      }
    }
    const open = new Set(nodes.map((_, i) => i))
    const costs = nodes.map(() => Infinity),
      prev = nodes.map(() => -1)
    costs[n] = 0
    while (open.size) {
      let best = Infinity,
        i = -1
      for (const j of open)
        if (costs[j] < best) {
          i = j
          best = costs[j]
        }
      if (i === -1) return null
      open.delete(i)
      if (i === n + 1) {
        const result: Point[] = []
        for (let j = i; j !== n; j = prev[j]) result.unshift({ ...nodes[j] })
        return result
      }
      if (i < n && !links[i])
        links[i] = corners.map((b) => (clearPath(nodes[i], b) ? distance(nodes[i], b) : Infinity))
      for (const j of open) {
        const step =
          i < n && j < n
            ? links[i][j]
            : clearPath(nodes[i], nodes[j])
              ? distance(nodes[i], nodes[j])
              : Infinity
        if (best + step < costs[j] && free(nodes[i], nodes[j])) {
          costs[j] = best + step
          prev[j] = i
        }
      }
    }
    return null
  }

  return { walkable, clearPath, route }
}
