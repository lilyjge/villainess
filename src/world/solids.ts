import { architecture, hall, type Rect } from '../core/plan.ts'
import { caseParts, lidPoint } from './geometry.ts'
import type { Box, Chest, Panel, Rotation, State, XYZ } from './types.ts'

// Reuse the measured table top, apron, legs and low shelf from the mesh.
// Routing still uses a single footprint to leave clearance for clothing.
export function furniture(t: Box) {
  const { width: w, depth: d, height: h, y, x, z } = t
  if (h < 0.32) return [t]
  const leg = Math.min(0.064, 0.14 * d, 0.1 * w)
  const parts: Box[] = [
    { ...t, y: y + h - 0.06, height: 0.06 },
    { x, z, y: y + h - 0.15, width: w - leg * 1.4, height: 0.09, depth: d - leg * 1.4 },
    { x, z, y: y + 0.2155, width: w - leg * 1.6, height: 0.029, depth: d - leg * 1.6 },
  ]
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      parts.push({
        x: x + i * (w / 2 - leg),
        z: z + j * (d / 2 - leg),
        y,
        width: leg,
        depth: leg,
        height: h - 0.06,
      })
    }
  return parts
}

function block(r: Rect, y: number, height: number): Box {
  return {
    x: (r.left + r.right) / 2,
    z: (r.far + r.near) / 2,
    y,
    height,
    width: r.right - r.left,
    depth: r.near - r.far,
  }
}

export function lidPose(c: Chest) {
  const local: XYZ = { x: 0, y: c.rim / 2, z: c.depth / 2 }
  return {
    at: lidPoint(c, local),
    q: { x: -Math.sin(c.angle / 2), y: 0, z: 0, w: Math.cos(c.angle / 2) },
  }
}

// A rigid body needs actual height, not a navigation clearance rectangle.
// The moon opening is cut in horizontal slices. Garden beds and roof edges
// use coarse collision volumes. No cameras or mesh reads enter the world.
export function solids(s: State, add: (b: Box, q?: Rotation, moving?: Panel | Chest) => void) {
  const floor = s.floor ?? s.courtBounds ?? hall.bounds
  const { left, right, far, near } = floor
  add(block(floor, -0.3, 0.3))
  for (const x of [left - 0.1, right + 0.1])
    add(block({ left: x - 0.1, right: x + 0.1, near, far }, 0, 4))
  for (const z of [near + 0.1, far - 0.1])
    add(block({ left, right, near: z + 0.1, far: z - 0.1 }, 0, 4))
  if (!s.floor) {
    const { arch } = hall
    for (let i = 0; i < 32; i++) {
      const dy = 3.04 / 32
      const w = Math.sqrt(Math.max(0, arch.radius ** 2 - ((i + 0.5) * dy - arch.center) ** 2))
      const cut = { far: arch.z - 0.146, near: arch.z + 0.146 }
      add(block({ left, right: arch.x - w, ...cut }, dy * i, dy))
      add(block({ left: arch.x + w, right, ...cut }, dy * i, dy))
    }
    for (const [name, box] of Object.entries(architecture)) {
      if (
        name === 'westWing' ||
        name === 'eastWing' ||
        name === 'garden' ||
        (name === 'rooms' && s.westRooms)
      )
        continue
      add(block(box, 0, name === 'rooms' ? 3.36 : 0.36))
    }
    add(block({ ...architecture.garden, right: architecture.garden.left + 0.16 }, 0, 0.85))
    add(block({ left: hall.wall, right: hall.rail, near: hall.front, far: hall.end }, 3.4, 0.18))
  }
  for (const p of s.panels) if (!p.open) add(p, undefined, p.rail ? p : undefined)
  for (const t of s.tables) for (const b of furniture(t)) add(b)
  for (const c of s.cases) {
    for (const b of caseParts(c)) add(b)
    const { at, q } = lidPose(c)
    add({ ...at, y: at.y - c.rim / 2, width: c.width, height: c.rim, depth: c.depth }, q, c)
  }
}
