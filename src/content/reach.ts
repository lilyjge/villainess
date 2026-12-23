import type { Setup, Item } from '../world/types.ts'

export const paper: Omit<Item, 'location'> = {
  id: 'slip',
  label: 'paper',
  width: 0.18,
  depth: 0.104,
  height: 0.005,
  grip: 0.01,
  kg: 0.015,
  color: 0xffefc7,
}
export const stone: Omit<Item, 'location'> = {
  id: 'sample',
  label: 'unfamiliar weight',
  width: 0.091,
  depth: 0.066,
  height: 0.056,
  grip: 0.063,
  kg: 0.21,
  color: 0x328a81,
  finish: 'polished',
}

export function desktop(item = paper): Setup {
  const height = 1.06
  return {
    people: [
      { id: 'reader', x: -0.123, z: 0.475, yaw: Math.PI, gaze: { yaw: -0.24, pitch: 0.89 } },
      { id: 'neighbour', x: 0.123, z: -0.475, yaw: 0, gaze: { yaw: -0.24, pitch: 0.89 } },
    ],
    tables: [{ x: 0, y: 0, z: 0, height, width: 0.54, depth: 0.266 }],
    cases: [],
    panels: [],
    items: [{ ...item, location: { at: { x: 0, y: height, z: 0 } } }],
  }
}
