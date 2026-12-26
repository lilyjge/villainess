// Measured bays from the gallery. Place the centre of a threshold and
// choose which way the front faces. The same transform lays out walls,
// sliding leaves, columns and the spectator and sensor roof.
import { hall, type Point } from '../core/plan.ts'
import type { Panel, Room } from '../world/types.ts'

const cardinal = { south: 0, east: 1, north: 2, west: 3 }
export type Pavilion = Point & {
  bays: 3 | 5 | 7
  facing: keyof typeof cardinal
  closed?: boolean
}
export const depth = 5.12
const opening = 0.92

export function furnishHalls(room: Room, specs: Pavilion[]): Room {
  if (!Array.isArray(specs) || specs.length > 12) throw Error('Expected a list of pavilions')
  const panels = [...room.panels]
  const canopies = specs.map((spec) => {
    const { x, z, bays, facing, closed } = spec
    if (
      ![x, z].every(Number.isFinite) ||
      ![3, 5, 7].includes(bays) ||
      !Object.hasOwn(cardinal, facing) ||
      (closed !== undefined && typeof closed !== 'boolean')
    )
      throw Error('Invalid pavilion')
    const yaw = (cardinal[facing] * Math.PI) / 2
    const c = Math.round(Math.cos(yaw)),
      d = Math.round(Math.sin(yaw))
    const point = (u: number, v: number) => ({ x: x + c * u + d * v, z: z + c * v - d * u })
    const width = bays * hall.bay
    const place = (
      u: number,
      v: number,
      w: number,
      h: number,
      t: number,
      finish: Panel['finish'],
      loss = 34,
    ) => {
      const panel: Panel = {
        ...point(u, v),
        y: 0,
        width: c ? w : t,
        depth: c ? t : w,
        height: h,
        finish,
        loss,
      }
      panels.push(panel)
      return panel
    }
    for (let i = 0; i <= bays; i++)
      place((i - bays / 2) * hall.bay, 0.49, 0.4, 3.32, 0.4, 'column', 6)
    for (const sign of [-1, 1]) {
      place((sign * width) / 2, -depth / 2, 0.15, 3.37, depth, 'plaster')
      place((sign * (opening + hall.bay / 2)) / 2, 0, hall.bay / 2 - opening, 3.35, 0.13, 'plaster')
      // Park the two leaves clear of the opening. The finish projects
      // slightly from the face, leaving clearance behind each panel.
      const shut = (sign * opening) / 2,
        aside = sign * 1.45
      const leaf = place(closed ? shut : aside, 0.13, opening, 2.93, 0.06, 'lattice', 29)
      const along = (u: number) => (c ? point(u, 0).x : point(u, 0).z)
      leaf.rail = { closed: along(shut), opened: along(aside) }
    }
    for (let i = 0; i < bays; i++) {
      const middle = (i - (bays - 1) / 2) * hall.bay
      if (middle !== 0)
        for (const side of [-1, 1])
          place(middle + (side * hall.bay) / 4, 0, hall.bay / 2, 3.34, 0.13, 'lattice', 26)
      if (middle === 0) place(middle, -depth, hall.bay, 3.34, 0.13, 'silk')
      else
        for (const side of [-1, 1])
          place(middle + (side * hall.bay) / 4, -depth, hall.bay / 2, 3.34, 0.13, 'lattice')
    }
    return { x, z, bays, yaw }
  })
  return { ...room, panels, canopies }
}
