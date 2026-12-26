import type { Item, Rotation, Size, XYZ } from './types.ts'

export const upright: Rotation = { x: 0, y: 0, z: 0, w: 1 }
export function rotate(q: Rotation, p: XYZ, inverse = false): XYZ {
  const { x, y, z } = q,
    w = inverse ? -q.w : q.w
  const u = 2 * (y * p.z - z * p.y),
    v = 2 * (z * p.x - x * p.z),
    t = 2 * (x * p.y - y * p.x)
  return {
    x: p.x + w * u + y * t - z * v,
    y: p.y + w * v + z * u - x * t,
    z: p.z + w * t + x * v - y * u,
  }
}

// Locations retain the existing convention of x,z at the centre and
// y at the lowest point. A tilted body's centre lies half a span above it.
export function extent(item: Item): Size {
  const { width, height, depth, rotation: q } = item
  if (!q) return { width, height, depth }
  const x = rotate(q, { x: 1, y: 0, z: 0 }),
    y = rotate(q, { x: 0, y: 1, z: 0 }),
    z = rotate(q, { x: 0, y: 0, z: 1 })
  const span = (d: keyof XYZ) =>
    Math.abs(y[d]) * height +
    (item.shape === 'cylinder'
      ? Math.hypot(x[d], z[d]) * width
      : Math.abs(x[d]) * width + Math.abs(z[d]) * depth)
  return { width: span('x'), height: span('y'), depth: span('z') }
}

export function center(item: Item, base: XYZ): XYZ {
  return { x: base.x, y: base.y + extent(item).height / 2, z: base.z }
}

// Avoid picking an empty corner of a rotated bounding box.
export function onSolid(item: Item, base: XYZ, point: XYZ, slack: number) {
  const c = center(item, base)
  const local = rotate(
    item.rotation ?? upright,
    { x: point.x - c.x, y: point.y - c.y, z: point.z - c.z },
    true,
  )
  return (
    Math.abs(local.y) <= item.height / 2 + slack &&
    (item.shape === 'cylinder'
      ? Math.hypot(local.x, local.z) <= item.width / 2 + slack
      : Math.abs(local.x) <= item.width / 2 + slack && Math.abs(local.z) <= item.depth / 2 + slack)
  )
}

// The displayed mesh has its origin at the bottom of its unrotated shape.
export function objectOrigin(item: Item, base: XYZ) {
  if (!item.rotation) return base
  const c = center(item, base)
  const d = rotate(item.rotation, { x: 0, y: item.height / 2, z: 0 })
  return { x: c.x - d.x, y: c.y - d.y, z: c.z - d.z }
}
