import type { Setup } from '../world/types.ts'

// Fit one bay of the gallery. The gallery wall and garden rail close the sides.
export const room: Setup = {
  people: [{ id: 'resident', x: 0, z: 3, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.23 } }],
  panels: [
    ...[-1.62, 0, 1.62].map((x) => ({
      x,
      y: 0,
      z: -2,
      width: 1.62,
      height: 3.3,
      depth: 0.09,
      loss: 24,
      finish: x === 0 ? ('silk' as const) : ('lattice' as const),
    })),
    { x: 0, y: 0, z: 4.3, width: 5, height: 3.3, depth: 0.1, loss: 24, finish: 'plaster' },
    { x: -1.66, y: 0, z: 1.55, width: 1.5, height: 0.83, depth: 0.18, loss: 8, finish: 'plaster' },
  ],
  tables: [
    { x: 0, y: 0, z: 0.4, width: 1.72, height: 1.02, depth: 1.16 },
    { x: 1.74, y: 0, z: 2.4, width: 0.42, height: 0.45, depth: 0.42 },
  ],
  cases: [],
  items: [
    {
      id: 'fruit',
      label: 'apple',
      finish: 'fruit',
      color: 0xe81429,
      width: 0.082,
      height: 0.082,
      depth: 0.082,
      grip: 0.078,
      kg: 0.19,
      location: { at: { x: 0.16, y: 1.02, z: -0.08 } },
    },
    {
      id: 'cord',
      label: 'coiled rope',
      finish: 'coil',
      color: 0xc58c49,
      width: 0.22,
      depth: 0.22,
      height: 0.046,
      grip: 0.04,
      kg: 0.48,
      location: { at: { x: -0.48, y: 1.02, z: 0.73 } },
    },
  ],
}
