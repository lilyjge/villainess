// A pair of leaves on the same track, with fixed returns. The pull stays
// in the opening even at the open stop, so either face remains accessible.
import type { Point } from '../core/plan.ts'
import type { Panel } from '../world/types.ts'
import type { Mark, Setting } from './setting.ts'

export type Doorway = Point & {
  facing: 'east' | 'west' | 'north' | 'south'
  span: number
  opening: number
  height: number
  loss: number
  closed?: boolean
}
export type NamedDoorway = Doorway & { name: string }
export function doorway(spec: Doorway) {
  const { x, z, span, opening, height, loss, facing, closed } = spec
  const travel = opening / 2
  const lip = 0.16,
    pull = 0.08,
    leaf = travel + lip
  const board = span / 2 - leaf
  const angle = { east: Math.PI / 2, west: -Math.PI / 2, south: 0, north: Math.PI }[facing]
  if (
    ![angle, x, z, span, opening, height, loss].every(Number.isFinite) ||
    typeof facing !== 'string' ||
    (closed !== undefined && typeof closed !== 'boolean') ||
    loss < 0 ||
    height < 2 ||
    opening < 0.8 ||
    span / 2 < travel + leaf
  )
    throw Error('Invalid doorway dimensions')
  const c = Math.round(Math.cos(angle)),
    d = Math.round(Math.sin(angle))
  const point = (u: number, v: number) => ({ x: x + c * u + d * v, z: z + c * v - d * u })
  const along = (u: number) => (c ? point(u, 0).x : point(u, 0).z)
  const panels: Panel[] = []
  const stops: Record<string, Mark> = {}
  function panel(
    u: number,
    v: number,
    w: number,
    t: number,
    y: number,
    h: number,
    finish: Panel['finish'],
  ): Panel {
    const p: Panel = {
      ...point(u, v),
      y,
      width: c ? w : t,
      depth: c ? t : w,
      height: h,
      finish,
      loss,
    }
    panels.push(p)
    return p
  }
  for (const s of [-1, 1]) {
    // The low sill keeps the same fixed footprint as the original wall.
    panel((s * (travel + span / 2)) / 2, 0, span / 2 - travel, 0.16, 0, 0.022, 'sill')
    panel(s * (leaf + board / 2), -0.04, board, 0.08, 0.022, height - 0.022, 'lattice')
    const shut = (s * leaf) / 2,
      open = shut + s * travel
    const sliding = panel(
      closed ? shut : open,
      0.044,
      leaf,
      0.064,
      0.022,
      height - 0.022,
      'lattice',
    )
    sliding.rail = { closed: along(shut), opened: along(open), pull }
    // Centre the shoulder rather than the feet on the pull's path.
    // At the stop the initial view favours the handle's starting side.
    stops[s < 0 ? 'left' : 'right'] = {
      ...point(s * (pull + travel / 2 - 0.123), 0.45),
      yaw: Math.atan2(-d, -c) - (closed ? -0.18 : 0.465) * s,
      pitch: 0.62,
      passage: true,
    }
  }
  return { panels, stops }
}

export function screenPlaces(name: string, stops: Record<string, Mark>) {
  return Object.entries(stops).map(
    ([side, mark]) => [name + ' · ' + side + ' screen', mark] as const,
  )
}

// Keep a compact setting editable and serializable. Only the compiled
// layout carries solid leaves and standing points. Repeating the expansion
// on an already furnished layout cannot duplicate a wall.
export function furnishDoors(setting: Setting): Setting {
  if (setting.doorways === undefined) return setting
  const { room, doorways, ...rest } = setting
  if (
    !Array.isArray(doorways) ||
    doorways.length > 12 ||
    !rest.places ||
    Array.isArray(rest.places) ||
    typeof rest.places !== 'object'
  )
    throw Error('Expected a list of doorways and a map of places')
  const panels = [...room.panels],
    places = { ...rest.places }
  for (const spec of doorways) {
    if (typeof spec?.name !== 'string' || !spec.name.trim() || spec.name.length > 80)
      throw Error('Expected a short doorway name')
    const pair = doorway(spec)
    for (const [name, mark] of screenPlaces(spec.name, pair.stops)) {
      if (Object.hasOwn(places, name)) throw Error('Duplicate place: ' + name)
      places[name] = mark
    }
    panels.push(...pair.panels)
  }
  return { ...rest, room: { ...room, panels }, places }
}
