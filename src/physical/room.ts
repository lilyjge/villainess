import { palaceShell } from '../content/shell.ts'
import { solids } from '../world/solids.ts'
import type { Room } from '../world/types.ts'
import { parcels } from './fluid.ts'
import { seams } from './bonds.ts'
import { strand } from './cord.ts'
import { human } from './anatomy.ts'
import { humanBody } from './human/body.ts'
import {
  hz,
  baseRate,
  centre,
  dims,
  mul,
  add,
  type Fixture,
  type Part,
  type Vec,
} from './schema.ts'
export function layout(f: Fixture) {
  const room: Room = f.palace
    ? palaceShell()
    : {
        floor: f.gallery ? undefined : { left: -5, right: 5, far: -5, near: 5 },
        panels: [],
        tables: [],
        items: [],
        cases: [],
      }
  room.tables.push(...(f.tables ?? []))
  room.panels.push(...(f.panels ?? []))
  const leaves = [...(f.leaves ?? [])]
  room.panels = room.panels.filter((p) => {
    if (!p.rail) return true
    const a = p.width > p.depth ? 0 : 2
    const at = centre(p),
      axis: Vec = [0, 0, 0]
    const delta = p.rail.opened - p.rail.closed
    axis[a] = Math.sign(delta)
    const start = Math.abs(at[a] - p.rail.closed)
    at[a] = p.rail.closed
    leaves.push({
      part: { at, size: dims(p), kg: 12, loss: p.loss },
      axis,
      travel: Math.abs(delta),
      start,
    })
    return false
  })
  return { room, leaves }
}
export function build(f: Fixture) {
  const { room, leaves } = layout(f)
  const humans = f.people.map((p, i) => (p.anatomy === 'adult' ? humanBody(i, p) : human(i, p)))
  const parts: string[] = []
  const surfaces: { name: string; body: string; part: Part; free: boolean }[] = []
  const pairs: string[] = []
  const initial = new Map<string, number>()
  const blockers = new Map<string, number>()
  const shape = (p: Part, at: Vec, name: string, body = name, free = false) => {
    const cylinder = p.shape === 'cylinder'
    const dim =
      p.shape === 'sphere'
        ? `type="sphere" size="${p.size[0] / 2}" condim="6"`
        : cylinder
          ? `type="cylinder" size="${p.size[0] / 2} ${p.size[1] / 2}" euler="1.5707963268 0 0"`
          : `type="box" size="${mul(p.size, 0.5).join(' ')}"`
    if (p.loss) blockers.set(name, p.loss)
    const mu = p.mu ?? 0.58
    surfaces.push({ name, body, part: p, free })
    return `<geom name="${name}" group="${p.loss ? 1 : 0}" pos="${at.join(' ')}" ${dim} mass="${p.kg ?? 1}" friction="${mu} .002 .0002" solref=".0025 1" solmix=".01"/>`
  }
  solids(room, (b) => {
    const floor = parts.length === 0
    const panel = room.panels.find((p) => p === b)
    const part: Part = {
      at: centre(b),
      size: dims(b),
      mu: floor ? (f.floorMu ?? 1) : 0.55,
      loss: panel?.loss ?? (b.height > 1 ? 28 : 0),
    }
    parts.push(shape(part, part.at, 'fixed' + parts.length))
  })
  f.objects?.forEach((p, i) => {
    const name = 'loose' + i
    if (p.fixed && (p.velocity || p.spin)) throw Error('Fixed bodies cannot have velocities')
    const [x, y, z, w] = p.orientation ?? [0, 0, 0, 1]
    if (!Number.isFinite(Math.hypot(x, y, z, w)) || Math.hypot(x, y, z, w) < 1e-9)
      throw Error('Invalid initial rotation')
    const children = (p.pieces ?? []).map((piece, j) =>
      shape(piece, piece.at, name + '_' + j, name, !p.fixed),
    )
    parts.push(
      `<body name="${name}" pos="${p.at.join(' ')}" quat="${w} ${x} ${y} ${z}">${p.fixed ? '' : `<freejoint name="${name}"/>`}${shape(p, [0, 0, 0], name, name, !p.fixed)}${children.join('')}</body>`,
    )
  })
  if (f.fluid) parts.push(parcels(f.fluid))
  f.cords?.forEach((c, i) => parts.push(strand(c, i)))
  leaves.forEach(({ part, axis, travel, start, drag }, i) => {
    const name = 'leaf' + i
    initial.set(name, start)
    parts.push(
      `<body name="${name}" pos="${part.at.join(' ')}"><joint name="${name}" type="slide" axis="${axis.join(' ')}" range="0 ${travel}" solreflimit=".0042 2" damping="${drag ?? 6}" frictionloss=".38"/>${shape(part, [0, 0, 0], name)}</body>`,
    )
  })
  f.lids?.forEach(({ part, stop, start }, i) => {
    const name = 'lid' + i
    const offset: Vec = [0, 0, -part.size[2] / 2]
    initial.set(name, start)
    const additions = (part.pieces ?? []).map((p, j) =>
      shape(p, add(offset, p.at), name + '_' + j, name),
    )
    parts.push(
      `<body name="${name}" pos="${add(part.at, mul(offset, -1)).join(' ')}"><joint name="${name}" axis="1 0 0" range="0 ${stop}" armature=".003" solreflimit=".0042 2" solimplimit=".999 .999 .001" damping=".07" frictionloss=".015"/>${shape(part, offset, name)}${additions.join('')}</body>`,
    )
  })
  // Hard surfaces need separate compression and sliding times. With
  // equal damping a block sliding at 2 m/s hopped 34 mm off a flat floor.
  // Use MuJoCo's pair parameters whenever a loose part is involved. Body
  // contacts keep native material mixing and the softer tissue response.
  for (const [i, a] of surfaces.entries()) {
    if (!a.free) continue
    for (const [j, b] of surfaces.entries()) {
      if (a.body === b.body || (b.free && j < i)) continue
      const mixed = Math.sqrt((a.part.mu ?? 0.58) * (b.part.mu ?? 0.58))
      const dim = a.part.shape || b.part.shape ? 6 : 3
      pairs.push(
        `<pair geom1="${a.name}" geom2="${b.name}" condim="${dim}" friction="${mixed} ${mixed} .002 .0002 .0002" solref=".0025 1" solreffriction=".045 1" solimp=".94 .99 .002"/>`,
      )
    }
  }
  const substeps = f.substeps ?? baseRate / hz
  if (!Number.isSafeInteger(substeps) || substeps < 1 || substeps > 128)
    throw Error('Invalid physics rate')
  if (
    f.people.some(
      (p) => p.anatomy === 'adult' && substeps < Math.max(8, 7 / Math.sqrt(p.scale ?? 1)),
    )
  )
    throw Error('Adult joints require at least 480 Hz at ordinary stature')
  const refine = f.refine ?? true
  // Use the native primal friction pass to suppress slow creep of a
  // resting load without raising the sliding coefficients. Earlier
  // recordings used regularized friction alone and an impedance ratio of 5.
  const noSlip = f.noSlip !== false
  const xml = `<mujoco model="Palace">
 <compiler angle="radian" autolimits="true"/>
 <option timestep="${1 / (hz * substeps)}" integrator="implicitfast" gravity="0 -9.81 0" cone="elliptic" fricmix="geometric" iterations="12" tolerance="1e-8" impratio="${noSlip ? 10 : 5}" noslip_iterations="${noSlip ? 1 : 0}">
   <flag speculative="enable" primalnoslip="${noSlip ? 'enable' : 'disable'}"/>
 </option>
 <default>
   <joint solreflimit=".01 1"/>
   <geom friction=".65 .003 .0001" solref=".009 1" solimp=".94 .99 .002"/>
   <default class="sole"><geom friction="1 .009 .001"/></default>
   <default class="pad"><geom friction="1.3 .015 .001" condim="4"/></default>
 </default>
 <worldbody>${parts.join('\n')}${humans.map((h) => h.body).join('\n')}</worldbody>
 <contact>${pairs.join('')}${humans.map((h) => h.excludes).join('')}</contact>${seams(f)}
 <sensor>${humans.map((_, i) => `<gyro site="p${i}_ear"/><accelerometer site="p${i}_ear"/>`).join('')}</sensor>
 <actuator>${humans.map((h) => h.motors).join('')}</actuator>
 </mujoco>`
  return { xml, humans, initial, blockers, substeps, refine, noSlip, room, leaves }
}
