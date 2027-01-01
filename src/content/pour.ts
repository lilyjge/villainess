import { lid } from './physical.ts'
import { detail } from './manipulation.ts'
import type { Part, Vec } from '../physical/schema.ts'

function vessel(
  at: Vec,
  width: number,
  depth: number,
  rim: number,
  kg: number,
  color: number,
): Part {
  const t = 0.009
  const wall = (at: Vec, size: Vec) => ({ at, size, color, mu: 0.35, kg: kg / 8 })
  return {
    at,
    size: [width, t, depth],
    kg: kg / 2,
    color,
    mu: 0.35,
    pieces: [-1, 1].flatMap((k) => [
      wall([(k * (width - t)) / 2, (rim + t) / 2, 0], [t, rim, depth]),
      wall([0, (rim + t) / 2, (k * (depth - t)) / 2], [width - 2 * t, rim, t]),
    ]),
  }
}
export type Pour = 'level' | 'tip' | 'narrow' | 'miss'
export function pour(trial: Pour = 'tip', side: 3 | 4 = 3) {
  const s = lid()
  s.fixture.name =
    'Pour · ' +
    {
      tip: 'tip the cup',
      level: 'leave the cup level',
      narrow: 'small receiver',
      miss: 'miss the bowl',
    }[trial] +
    (side === 4 ? ' · 64 samples' : '')
  s.note =
    trial === 'level'
      ? 'Keep the hand lowered. The liquid settles in an open cup.'
      : 'Raise a hand under the lever. Follow the blue liquid samples into or past the loose bowl.'
  const p = s.fixture.people[0]
  Object.assign(p, detail, { balance: 'delayed' })
  const source: Vec = [-0.17, 1.174, 0.425]
  const cup = vessel(source, 0.103, 0.108, 0.082, 0.119, 0x854732)
  cup.pieces!.push({ at: [0, 0, -0.082], size: [0.105, 0.012, 0.056], color: 0x774127, kg: 0.02 })
  s.fixture.lids = [{ part: cup, start: 0, stop: 1.96 }]
  s.fixture.tables![0].z = 0.595
  s.fixture.tables![0].depth = 0.66
  s.fixture.objects = [
    vessel(
      [trial === 'miss' ? 0.062 : -0.17, 0.9815, 0.727],
      trial === 'narrow' ? 0.176 : 0.302,
      trial === 'narrow' ? 0.198 : 0.3,
      0.082,
      0.365,
      0x397c6b,
    ),
    ...[-1, 1].map((k) => ({
      at: [-0.17 + k * 0.067, 1.079, 0.479] as Vec,
      size: [0.022, 0.204, 0.033] as Vec,
      fixed: true,
      color: 0x78482f,
    })),
  ]
  // Keep the same 72 mm cube and centre of mass. Halving the time
  // step and increasing the spatial resolution are separate checks.
  const spacing = side === 3 ? 0.024 : 0.018
  const first = side === 3 ? 0.018 : 0.015
  const centre = (side - 1) / 2
  const points: Vec[] = []
  for (let i = 0; i < side; i++)
    for (let j = 0; j < side; j++)
      for (let k = 0; k < side; k++)
        points.push([
          source[0] + (i - centre) * spacing,
          source[1] + first + j * spacing,
          source[2] + (k - centre) * spacing,
        ])
  s.fixture.fluid = { points, spacing, density: 1000 }
  const [, up] = s.commands.filter((c) => c.kind === 'reach')
  up.wrist = [-0.17, 1.325, 0.415]
  up.fade = 70
  if (trial === 'level') s.commands = s.commands.filter((c) => c.at === 0)
  s.duration = 205
  s.camera = { eye: [-0.927, 1.59, 0.704], target: [-0.174, 1.12, 0.525], aspect: 1.45 }
  return s
}
export const pourStudies = [
  pour(),
  pour('level'),
  pour('narrow'),
  pour('miss'),
  pour('tip', 4),
  pour('narrow', 4),
]
