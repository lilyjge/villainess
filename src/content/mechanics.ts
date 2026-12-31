// No timed forces in these trials. All motion of the free loads comes from
// their initial state, gravity and contact with the room or another body.
import type { ObjectSetup, Vec } from '../physical/schema.ts'
import type { Study } from './physical.ts'

export function impact(heavy = false): Study {
  return {
    camera: { eye: [-3.5, 1.28, -0.55], target: [0, 0.85, -0.28] },
    fixture: {
      name: heavy ? 'Heavy impact' : 'Light impact',
      people: [{ x: 0, z: 0 }],
      objects: [
        {
          at: [0, 0.482, 1.4],
          size: [0.19, 0.19, 0.19],
          kg: heavy ? 20 : 1,
          shape: 'sphere',
          color: 0x147268,
          velocity: [0, 3.924, -3],
        },
      ],
    },
    commands: [{ at: 0, actor: 0, kind: 'off', system: 'recovery', duration: 200 }],
    disturbances: [],
    duration: 138,
    note: 'A free ball meets the torso at the top of its arc. The recovery step is off. Only the mass changes between trials.',
  }
}
export function incline(slick = false): Study {
  const angle = 0.275,
    c = Math.cos(angle),
    s = Math.sin(angle)
  const tilt: ObjectSetup['orientation'] = [0, 0, -Math.sin(angle / 2), Math.cos(angle / 2)]
  const place = (along: number, above: number, lane = 0): Vec => [
    along * c + above * s,
    0.89 - along * s + above * c,
    0.76 + lane * 0.225,
  ]
  const loose = (lane: number): ObjectSetup => ({
    at: place(-0.81, 0.1, lane),
    size: [0.13, 0.13, 0.13],
    kg: 0.45,
    mu: 0.62,
  })
  const legs: ObjectSetup[] = []
  for (const x of [-0.85, 0.85])
    for (const z of [0.45, 1.07]) {
      const h = 0.89 - (x * s) / c - 0.035 / c
      legs.push({ fixed: true, at: [x, h / 2, z], size: [0.092, h, 0.092], color: 0x6e3627 })
    }
  return {
    camera: { eye: [1.26, 1.94, 3.49], target: [0, 0.97, 0.72] },
    fixture: {
      name: slick ? 'Sliding block' : 'Rolling and sticking',
      people: [{ x: -0.54, z: 0, yaw: 0.48 }],
      objects: [
        { ...loose(0), shape: 'sphere', color: 0xb53021 },
        {
          ...loose(1),
          shape: 'cylinder',
          orientation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2],
          color: 0x277666,
        },
        { ...loose(-1), orientation: tilt, mu: slick ? 0.025 : 0.62, color: 0xc48831 },
        {
          fixed: true,
          at: place(0, 0),
          size: [2.08, 0.07, 0.76],
          orientation: tilt,
          mu: 0.62,
          color: 0x722a22,
        },
        {
          fixed: true,
          at: place(1, 0.115),
          size: [0.04, 0.16, 0.76],
          orientation: tilt,
          color: 0x67231b,
        },
        ...legs,
      ],
    },
    disturbances: [],
    commands: [],
    duration: 156,
    note: 'A sphere, a cylinder and a cube start at rest on the same slope. Compare rolling, static friction and sliding.',
  }
}
