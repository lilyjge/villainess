import { mul, sign, type Side, type Vec } from '../physical/schema.ts'
import type { Study } from './physical.ts'

function shelf(trial: 'original' | 'high' | 'left' | 'far', title: string, note: string): Study {
  const left = trial === 'left'
  const side: Side = left ? 'L' : 'R'
  const scale = left ? 0.92 : 1
  const extra = trial === 'far' ? 0.2 : 0
  const x = sign(side) * 0.205
  const body = (v: Vec) => mul(v, scale)
  // Lift close to the chest before extending over the front edge. The
  // wrist inputs stay in unit-stature body metres even for the shorter arm.
  const waypoints: [at: number, height: number, forward: number][] = [
    [0, 1.265, 0.2],
    [80, 1.45, 0.16],
    [160, 1.66, 0.14],
    [240, 1.68, 0.38 + extra],
  ]
  return {
    fixture: {
      name: 'High shelf · ' + title,
      people: [{ x: 0, z: 0, scale, fingers: true, eyes: true, balance: 'delayed', senseDelay: 1 }],
      objects: [
        {
          at: body([x, 1.598, 0.45 + extra]),
          size: body([0.094, 0.126, left ? 0.094 : 0.067]),
          kg: 0.21,
          mu: 0.42,
          ...(left ? { shape: 'cylinder' } : {}),
          color: 0x328779,
        },
        {
          fixed: true,
          at: body([x, 1.515, 0.545]),
          size: body([0.49, 0.04, 0.33]),
          color: 0x87382c,
          pieces: [-1, 1].map((side) => ({
            at: body([side * 0.212, -0.7675, 0]),
            size: body([0.035, 1.495, 0.28]),
            color: 0x723128,
          })),
        },
      ],
    },
    camera: { eye: body([sign(side) * 1.25, 1.99, 1.41]), target: body([x, 1.4, 0.28]) },
    commands: waypoints.map(([at, y, z]) => ({
      actor: 0,
      kind: 'reach',
      side,
      at,
      duration: 420,
      fade: 75,
      wrist: [sign(side) * 0.17, y, z],
      ...(trial === 'original' ? {} : { high: true }),
    })),
    duration: 360,
    disturbances: [],
    note,
  }
}

export const overheadStudies: Study[] = [
  shelf(
    'original',
    'Original reach',
    'The usual arm path swings sideways as the wrist target crosses shoulder height.',
  ),
  shelf(
    'high',
    'Raised arm',
    'Use the same wrist targets with a raised arm. Watch the fingertips push the loose block.',
  ),
  shelf(
    'left',
    'Left hand',
    'A shorter person uses the other hand to push a cylinder on a lower shelf.',
  ),
  shelf(
    'far',
    'Beyond reach',
    'Move the block and the last wrist request 20 cm farther away. The fingers meet the shelf and fall short of the block.',
  ),
]
