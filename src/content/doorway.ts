// A pair of leaves on the same track, with fixed returns. The pull stays
// in the opening even at the open stop, so either face remains accessible.
import type { Point } from '../core/plan.ts'
import type { Panel } from '../world/types.ts'
type Mark = Point & { yaw: number; pitch: number; passage: true }

export type Doorway = Point & {
  facing: 'east' | 'west' | 'north' | 'south'
  span: number
  opening: number
  height: number
  loss: number
  closed?: boolean
}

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
