// Recorded blocking for two ordinary storage errands. Only the controller
// knows these marks. The simulation never receives a request to "hide" or "find".
import type { Point } from '../core/plan.ts'
import { lidPoint } from '../world/geometry.ts'
import type { Command, Item, Setup } from '../world/types.ts'

type Errand = {
  source: Point
  destination: Point
  divider: Point
  observer: Point
  object: Omit<Item, 'location'>
}
export const gallery: Errand = {
  observer: { x: 0, z: 1.22 },
  source: { x: 1.28, z: 0.4 },
  destination: { x: -1, z: 3.45 },
  divider: { x: -1.3, z: 0.3 },
  object: {
    id: 'bamboo',
    label: 'folded fan',
    finish: 'pleated',
    width: 0.28,
    depth: 0.046,
    height: 0.022,
    kg: 0.12,
    grip: 0.035,
    color: 0xeec577,
  },
}
export const outerCourt: Errand = {
  observer: { x: 0.35, z: -5.1 },
  source: { x: -2.4, z: -7.45 },
  destination: { x: 2.6, z: -6.15 },
  divider: { x: 0.08, z: -6.56 },
  object: {
    id: 'stone',
    label: 'jade seal',
    finish: 'polished',
    width: 0.057,
    depth: 0.054,
    height: 0.088,
    kg: 0.32,
    grip: 0.054,
    color: 0x409e8b,
  },
}

export function storage(data: Errand) {
  const { source, destination, divider, object } = data
  const table = (p: Point) => ({ ...p, y: 0, width: 0.9, depth: 0.4, height: 1.015 })
  const at = (p: Point) => ({ x: p.x - 0.123, z: p.z + 0.54 })
  const box = {
    ...destination,
    z: destination.z + 0.065,
    y: table(destination).height,
    width: 0.44,
    depth: 0.25,
    rim: 0.014,
    height: 0.12,
    angle: 0,
  }
  const origin = { x: source.x, y: table(source).height, z: source.z + 0.12 }
  const setup: Setup = {
    people: [
      { id: 'first', ...at(source), yaw: Math.PI, gaze: { yaw: -0.23, pitch: 0.84 } },
      { id: 'second', ...data.observer, yaw: Math.PI },
    ],
    tables: [table(source), table(destination)],
    cases: [box],
    panels: [{ ...divider, width: 1.5, depth: 0.09, y: 0, height: 1.96, loss: 5, finish: 'silk' }],
    items: [{ ...object, location: { at: origin } }],
  }
  const inside = { x: box.x, y: box.y + box.rim, z: box.z + 0.024 }
  const edge = { x: -0.11, y: 0, z: box.depth }
  const handle = lidPoint(box, edge)
  const attend: Command[] = [
    { action: 'walk', to: at(destination) },
    { action: 'turn', yaw: Math.PI },
    { action: 'look', gaze: { yaw: -0.25, pitch: 0.86 } },
  ]
  const open: Command = { action: 'open', hand: 'left', at: handle }
  const close: Command = {
    action: 'close',
    hand: 'left',
    at: lidPoint({ ...box, angle: Math.PI / 2 }, edge),
  }
  const ahead: Command = { action: 'look', gaze: { yaw: 0, pitch: 0 } }
  const putAway: Command[] = [
    { action: 'reach', hand: 'right', at: { ...origin, y: origin.y + object.height } },
    ahead,
    ...attend,
    open,
    { action: 'place', hand: 'right', at: inside },
    close,
    ahead,
    { action: 'walk', to: at(source) },
  ]
  const look: Command[] = [
    ...attend,
    { action: 'wait', ticks: 60 },
    open,
    { action: 'wait', ticks: 60 },
  ]
  return { setup, putAway, look, inside, handle }
}
