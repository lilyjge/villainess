import type { Study } from './physical.ts'
import { detail } from './manipulation.ts'

// The slide is free to yield vertically under load. Its weight alone is
// below the friction threshold of the guide.
export function drape(rigid = false, width = 0.046, offset = 0): Study {
  const side = width > 0.07
  return {
    fixture: {
      name:
        'Cord · ' +
        (rigid
          ? 'rigid comparison'
          : offset
            ? 'off centre'
            : side
              ? 'wide support'
              : 'catch on a peg'),
      people: [{ x: 0, z: 0, pose: { pitch: 0.57 }, ...detail, balance: 'delayed' }],
      cords: [
        {
          at: [-0.34 + offset, 1.29, 0.45],
          length: 0.68,
          links: 17,
          radius: 0.009,
          kg: 0.136,
          rigid,
        },
      ],
      leaves: [
        {
          part: { at: [0, 1.085, 0.48], size: [width, 0.037, 0.21], color: 0x37695d, kg: 0.025 },
          axis: [0, -1, 0],
          start: 0,
          travel: 0.068,
          drag: 4,
          solid: true,
        },
      ],
      objects: [
        { at: [0, 0.605, 0.635], size: [0.098, 1.21, 0.096], fixed: true, color: 0x9c6143 },
        { at: [0, 0.022, 0.65], size: [0.36, 0.044, 0.27], fixed: true, color: 0x653727 },
      ],
    },
    commands: [{ actor: 0, kind: 'gaze', pitch: 0.57, yaw: 0, at: 0, duration: 900 }],
    disturbances: [],
    duration: 205,
    camera: { eye: [0.74, 1.28, -0.16], target: [0, 1.015, 0.443], aspect: 1.36 },
    note: rigid
      ? 'All 17 segments are fixed together. Their mass, surface and starting height match the free cord.'
      : 'The support can move down 68 mm. Follow both ends of the line and the support as the weight lands.',
  }
}
export const cordStudies = [drape(), drape(true), drape(false, 0.112), drape(false, 0.046, 0.243)]
