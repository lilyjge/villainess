// Construction coordinates are millimetres from the parent joint, in a neutral
// anatomical pose. +X is the person's left, +Y up, +Z forward. SI at the API.
import { mul, type Axis, type Person, type Vec } from '../schema.ts'

export const rad = Math.PI / 180
export const x: Vec = [1, 0, 0],
  y: Vec = [0, 1, 0],
  z: Vec = [0, 0, 1],
  forward: Vec = [-1, 0, 0]
export const unit = (v: Vec): Vec => mul(v, 1 / Math.hypot(...v))
type Region = NonNullable<Axis['region']>
export type Drive = Omit<Axis, 'parent' | 'child'> & { armature: number }
export type Shape = {
  from: Vec
  to?: Vec
  radius: number
  share: number
  material?: 'pad' | 'sole' | 'soft'
}
export type Link = {
  name: string
  at: Vec
  kg: number
  inertia?: { center: Vec; radii: Vec }
  shapes: Shape[]
  joints: Drive[]
  children?: Link[]
  // Adjacent compound shapes can share a joint surface across an extra link.
  adjoining?: string[]
}

// Peak torque, servo stiffness, servo damping, reflected inertia, speed.
// Controller parameters are design choices for this surrogate, not fitted muscles.
export type Strength = [number, number, number, number, number]
export function hinge(
  region: Region,
  name: string,
  motion: string,
  direction: Vec,
  lo: number,
  hi: number,
  [effort, kp, kd, armature, speed]: Strength,
  rest = 0,
): Drive {
  return {
    region,
    name,
    motion,
    direction: unit(direction),
    range: [lo * rad, hi * rad],
    rest: rest * rad,
    effort,
    kp,
    kd,
    armature,
    speed,
  }
}
export function cap(
  from: Vec,
  to: Vec,
  radius: number,
  share = 1,
  material?: Shape['material'],
): Shape {
  return { from, to, radius, share, material }
}
export function ball(from: Vec, radius: number, share = 1, material?: Shape['material']): Shape {
  return { from, radius, share, material }
}

// Fraction of the mass of the whole body. Rounded percentages sum to 99.99.
// Each term for a limb represents ONE side.
export const mass = {
  trunk: 42.57,
  headNeck: 6.68,
  thigh: 14.78,
  shin: 4.81,
  foot: 1.29,
  arm: 2.55,
  forearm: 1.38,
  hand: 0.56,
}
export const kg = (percent: number) => (60 * percent) / 99.99
// De Leva (1996), Table 4, adult female, joint-centre endpoints.
// Fractions of proximal to distal length. Radius of gyration about
// sagittal (+Z), transverse (+X), and longitudinal (+Y) axes, in that order.
// Keep segment mass properties independent of the collision envelopes.
const limbs = {
  arm: [0.5754, 0.278, 0.26, 0.148],
  forearm: [0.4559, 0.261, 0.257, 0.094],
  thigh: [0.3612, 0.369, 0.364, 0.162],
  shin: [0.4416, 0.271, 0.267, 0.093],
} as const
export function limbInertia(
  segment: keyof typeof limbs,
  length: number,
): NonNullable<Link['inertia']> {
  const [center, sagittal, transverse, longitudinal] = limbs[segment]
  return {
    center: [0, -length * center, 0],
    radii: mul([transverse, longitudinal, sagittal], length),
  }
}

export const eyeSite: Vec = [0, 76, 89]
export function compile(id: number, p: Person, root: Link) {
  const scale = p.scale ?? 1,
    prefix = 'p' + id + '_'
  if (
    !(scale > 0 && Number.isFinite(scale)) ||
    ![p.x, p.z, p.elevation ?? 0, p.yaw ?? 0].every(Number.isFinite)
  )
    throw Error('Invalid adult placement or stature')
  if ((p.balance && p.balance !== 'off') || p.tighten || p.fingers === false || p.eyes === false)
    throw Error('Incompatible controller or body option for adult anatomy')
  const axes: Axis[] = [],
    motors: string[] = [],
    excludes: string[] = []
  const mm = (v: Vec) => mul(v, scale / 1000).join(' ')
  function visit(link: Link, parent?: Link): string {
    const body = prefix + link.name
    const offset = parent
      ? `pos="${mm(link.at)}"`
      : `pos="${p.x} ${(link.at[1] * scale) / 1000 + (p.elevation ?? 0)} ${p.z}" axisangle="0 1 0 ${p.yaw ?? 0}"`
    for (const other of link.adjoining ?? [])
      excludes.push(`<exclude body1="${body}" body2="${prefix + other}"/>`)
    const joints = parent
      ? link.joints
          .map(({ armature, ...a }) => {
            const name = prefix + a.name
            const effort = a.effort * scale ** 4
            const kd = a.kd * scale ** 4.5
            axes.push({
              ...a,
              parent: parent.name,
              child: link.name,
              effort,
              kp: a.kp * scale ** 4,
              kd,
              speed: a.speed! / Math.sqrt(scale),
            })
            motors.push(`<motor name="${name}" joint="${name}" ctrlrange="${-effort} ${effort}"/>`)
            return `<joint name="${name}" axis="${a.direction.join(' ')}" range="${a.range.join(' ')}" armature="${armature * scale ** 5}" damping="${kd * 0.055}" solreflimit=".004 1" solimplimit=".99 .999 .002"/>`
          })
          .join('')
      : `<freejoint name="${prefix}root"/>`
    const massKg = link.kg * scale ** 3
    let inertial = ''
    if (link.inertia) {
      const { center, radii } = link.inertia
      const moments = radii.map((r) => massKg * ((r * scale) / 1000) ** 2)
      inertial = `<inertial pos="${mm(center)}" mass="${massKg}" diaginertia="${moments.join(' ')}"/>`
    }
    const total = link.shapes.reduce((n, g) => n + g.share, 0)
    const geometry = link.shapes
      .map((g, i) => {
        const shape = g.to
          ? `type="capsule" fromto="${mm(g.from)} ${mm(g.to)}"`
          : `type="sphere" pos="${mm(g.from)}"`
        // Pad torsional friction has units of length. Keep the contact patch
        // smaller than the fingertip, independently of the old grasp studies.
        const mat =
          g.material === 'pad'
            ? `condim="4" friction="1 .0015 .0001" solref=".005 1" solimp=".95 .995 .001"`
            : g.material === 'soft'
              ? `solref=".026 1" solimp=".32 .98 ${0.016 * scale}"`
              : g.material
                ? 'class="sole"'
                : ''
        return `<geom name="${body}_${i}" ${shape} size="${(g.radius * scale) / 1000}" mass="${link.inertia ? 0 : (massKg * g.share) / total}" ${mat}/>`
      })
      .join('')
    const sites =
      link.name === 'Eyes'
        ? `<inertial pos="0 0 0" mass="${massKg}" diaginertia="${[1, 1, 1].map(() => 0.000004 * scale ** 5).join(' ')}"/><site name="${prefix}eye" pos="0 0 0" size=".002"/>`
        : link.name === 'Head'
          ? `<site name="${prefix}ear" pos="${mm([0, 50, 0])}" size=".002"/>`
          : ''
    return `<body name="${body}" ${offset}>${inertial}${joints}${geometry}${sites}${(link.children ?? []).map((c) => visit(c, link)).join('')}</body>`
  }
  const body = visit(root)
  for (const [name, angle] of Object.entries(p.pose ?? {})) {
    const a = axes.find((axis) => axis.name === name)
    if (!a || !Number.isFinite(angle) || angle < a.range[0] || angle > a.range[1])
      throw Error('Invalid starting angle for adult joint ' + name)
  }
  return { body, axes, motors: motors.join(''), excludes: excludes.join('') }
}
