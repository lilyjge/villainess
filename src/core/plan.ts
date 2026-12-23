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
  screen: { x: -1.38, z: 0.45, width: 1.5, height: 1.96 },
  stand: { x: 1.6, z: 0.44, width: 0.69, depth: 0.5, height: 0.82 },
  start: { x: 0, z: 1.19 },
} as const
export const hook = { x: hall.stand.x, y: 1.137, z: hall.stand.z + 0.115 }
export const atStand = { x: hook.x - 0.244, z: hook.z + 0.48 }
export const clearance = 0.325

const { wall, rail, end, bounds: b, arch, screen, stand } = hall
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
export const barriers = {
  ...architecture,
  screen: rect(screen.x, screen.z, screen.width, 0.48),
  stand: rect(stand.x, stand.z, stand.width, stand.depth),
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
export function navigation(obstacles: Rect[], radius = clearance) {
  const limits = extend(hall.bounds, -radius)
  const solids = obstacles.map((r) => extend(r, radius))
  function walkable(p: Point): boolean {
    return inside(p, limits) && !solids.some((r) => inside(p, r))
  }

  const clearPath = (a: Point, b: Point) =>
    walkable(a) && walkable(b) && !solids.some((r) => crosses(a, b, r))

  const corners = solids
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
  const links = corners.map((a) =>
    corners.map((b) => (clearPath(a, b) ? distance(a, b) : Infinity)),
  )

  // Shortest route through the gallery and around furniture. Attach query endpoints
  // to the small graph of visible obstacle corners without rebuilding the whole map.
  function route(a: Point, b: Point): Point[] | null {
    if (!walkable(a) || !walkable(b)) return null
    if (clearPath(a, b)) return [{ ...b }]
    const n = corners.length,
      nodes = [...corners, a, b],
      open = new Set(nodes.map((_, i) => i))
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
      for (const j of open) {
        const step =
          i < n && j < n
            ? links[i][j]
            : clearPath(nodes[i], nodes[j])
              ? distance(nodes[i], nodes[j])
              : Infinity
        if (best + step < costs[j]) {
          costs[j] = best + step
          prev[j] = i
        }
      }
    }
    return null
  }

  return { walkable, clearPath, route }
}

export const { walkable, clearPath, route } = navigation(Object.values(barriers))
