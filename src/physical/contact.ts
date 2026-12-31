import { mj } from './mj.ts'
import { add, sub, mul, zero, type Vec } from './schema.ts'
import type { PhysicalWorld } from './world.ts'

// Sum the signed, full contact force from each surface. A hand can
// compress an object against its support, or carry it through shear.
export function reactions(w: PhysicalWorld, item: number) {
  const id = w.body('loose' + item)
  const surfaces = new Map<string, Vec>()
  const body = w.model.geom_bodyid
  for (const c of w.contacts) {
    const side = body[c.a] === id ? -1 : body[c.b] === id ? 1 : 0
    if (!side) continue
    const other = side === 1 ? c.a : c.b
    const name = w.names[body[other]]
    const key = name === 'world' ? w.geomNames[other] : name
    const force = surfaces.get(key) ?? zero()
    for (let k = 0; k < 3; k++) force[k] += side * c.vector[k]
    surfaces.set(key, force)
  }
  return surfaces
}
export function support(w: PhysicalWorld, item: number) {
  return [...reactions(w, item)].filter(([, v]) => v[1] > 0.01).map(([name]) => name)
}

export function local(w: PhysicalWorld, id: number, v: Vec): Vec {
  const m = w.data.xmat,
    i = id * 9
  return [0, 1, 2].map((j) => v[0] * m[i + j] + v[1] * m[i + 3 + j] + v[2] * m[i + 6 + j]) as Vec
}
function raycast(w: PhysicalWorld, from: Vec, unit: Vec, groups: number[]) {
  const id = new mj.IntBuffer(1),
    normal = new mj.DoubleBuffer(3)
  try {
    const distance = mj.mj_ray(w.model, w.data, from, unit, groups, true, -1, id, normal)
    return distance >= 0 ? { geom: id.GetView()[0] as number, distance } : undefined
  } finally {
    id.delete()
    normal.delete()
  }
}

// A spectator experiment uses the first collider on the ray, including
// furniture that can block a push even if a visual layer is cut away.
export function pick(w: PhysicalWorld, from: Vec, direction: Vec) {
  const length = Math.hypot(...direction)
  if (!(length > 0 && Number.isFinite(length)) || !from.every(Number.isFinite)) return
  const unit = mul(direction, 1 / length)
  const hit = raycast(w, from, unit, [1, 1, 1, 1, 1, 1])
  if (!hit) return
  const id = w.model.geom_bodyid[hit.geom]
  if (!w.model.body_weldid[id]) return
  const body = w.names[id]
  const at = add(from, mul(unit, hit.distance))
  return { body, point: local(w, id, sub(at, w.at(body))) }
}

// Query the actual blocking colliders, including the moving leaf. A
// nearest-barrier acoustic approximation shares the same aperture as sight.
export function occlusion(w: PhysicalWorld, from: Vec, to: Vec) {
  const ray = sub(to, from),
    len = Math.hypot(...ray)
  if (len < 0.0001) return 0
  const hit = raycast(w, from, mul(ray, 1 / len), [0, 1, 0, 0, 0, 0])
  return hit && hit.distance < len ? (w.spec.blockers.get(w.geomNames[hit.geom]) ?? 0) : 0
}
