import { hz, type Fluid } from './schema.ts'
import type { MjData, MjModel } from '@mujoco/mujoco'

// Small, weakly compressible pours. Collisions with solid geometry and
// reaction on the container are native. Only the interactions inside the
// liquid are computed here. Native bit 2 particles collide with bit 1
// solids but never get an additional hard sphere contact with one another.
export const drop = (i: number) => 'parcel' + i
export const parcelMass = (f: Fluid) => f.density * f.spacing ** 3
export function parcels(f: Fluid) {
  const { spacing, density, points, cohesion = 3, damping = 28 } = f
  if (
    !Array.isArray(points) ||
    points.length < 1 ||
    points.length > 256 ||
    ![spacing, density, damping, cohesion].every(Number.isFinite) ||
    spacing < 0.006 ||
    spacing > 0.12 ||
    density <= 0 ||
    density > 20000 ||
    damping < 0 ||
    damping > 200 ||
    cohesion < 0 ||
    cohesion > 20
  )
    throw Error('Invalid fluid')
  const rows: string[] = []
  for (const [i, p] of points.entries()) {
    if (
      p.length !== 3 ||
      !p.every(Number.isFinite) ||
      points
        .slice(0, i)
        .some((q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < spacing * 0.8)
    )
      throw Error('Invalid parcel spacing')
    const name = drop(i)
    rows.push(
      `<body name="${name}" pos="${p.join(' ')}"><freejoint name="${name}"/><geom name="${name}" type="sphere" size="${spacing / 2}" mass="${parcelMass(f)}" contype="2" conaffinity="1" friction=".006 .0001 .00005" solref=".003 1" solimp=".95 .99 .001"/></body>`,
    )
  }
  return rows.join('')
}

const soundSpeed = 2.7
const reach = 1.7
// Unit density on a simple cubic lattice, normalized poly6 kernel. Its
// support includes six face neighbours and twelve edge neighbours.
const kernel = (q2: number) => (1 - q2 / reach ** 2) ** 3
const normal = 1 / (1 + 6 * kernel(1) + 12 * kernel(2))

export class Liquid {
  readonly fluid: Fluid
  readonly ids: number[]
  private velocity: number[]
  private pressure: Float64Array
  readonly minSteps: number
  constructor(f: Fluid, ids: Map<string, number>, m: MjModel) {
    this.fluid = f
    this.ids = f.points.map((_, i) => ids.get(drop(i))!)
    this.velocity = this.ids.map((id) => m.jnt_dofadr[m.body_jntadr[id]])
    this.pressure = new Float64Array(this.ids.length)
    // Limit acoustic travel per substep even before any particles move.
    this.minSteps = Math.ceil(Math.max((4 * soundSpeed) / f.spacing, 6 * (f.damping ?? 28)) / hz)
  }
  apply(d: MjData) {
    const { ids, pressure, velocity, fluid } = this
    const { spacing, cohesion = 3, damping = 28 } = fluid
    const mass = parcelMass(fluid)
    const pos = d.xpos,
      v = d.qvel,
      loads = d.xfrc_applied
    const h = spacing * reach,
      radius2 = h * h
    pressure.fill(normal)
    // Compute density first. Recompute distances in the force pass so
    // all scratch state can be discarded at any replay boundary.
    for (let i = 0; i < ids.length; i++) {
      const a = 3 * ids[i]
      for (let j = i + 1; j < ids.length; j++) {
        const b = 3 * ids[j]
        const r2 =
          (pos[a] - pos[b]) ** 2 + (pos[a + 1] - pos[b + 1]) ** 2 + (pos[a + 2] - pos[b + 2]) ** 2
        if (r2 >= radius2) continue
        const w = normal * (1 - r2 / radius2) ** 3
        pressure[i] += w
        pressure[j] += w
      }
    }
    for (let i = 0; i < ids.length; i++) {
      const rho = pressure[i]
      pressure[i] = (soundSpeed ** 2 * Math.max(0, rho - 1)) / (rho * rho)
    }
    for (let i = 0; i < ids.length; i++) {
      const a = 3 * ids[i],
        u = velocity[i]
      for (let j = i + 1; j < ids.length; j++) {
        const b = 3 * ids[j],
          z = velocity[j]
        const x = pos[a] - pos[b],
          y = pos[a + 1] - pos[b + 1],
          t = pos[a + 2] - pos[b + 2]
        const r2 = x * x + y * y + t * t
        if (r2 >= radius2 || r2 === 0) continue
        const r = Math.sqrt(r2),
          w = 1 - r2 / radius2
        const gradient = ((6 * normal * r) / radius2) * w * w
        const speed =
          ((v[u] - v[z]) * x + (v[u + 1] - v[z + 1]) * y + (v[u + 2] - v[z + 2]) * t) / r
        // Positive pressure, short-range repulsion at a free surface,
        // radial viscosity and weak cohesion. All forces act in equal,
        // opposite pairs along the line of centres, preserving momentum.
        const core = (soundSpeed ** 2 / spacing) * Math.max(0, 1 - r / spacing)
        const tension = cohesion * Math.min(1, Math.max(0, 6 * (r / spacing - 1)))
        const k =
          (mass *
            ((pressure[i] + pressure[j]) * gradient + core - w * w * (damping * speed + tension))) /
          r
        loads[2 * a] += k * x
        loads[2 * a + 1] += k * y
        loads[2 * a + 2] += k * t
        loads[2 * b] -= k * x
        loads[2 * b + 1] -= k * y
        loads[2 * b + 2] -= k * t
      }
    }
  }
}
