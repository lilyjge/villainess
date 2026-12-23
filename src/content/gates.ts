import type { Setup, Hand } from '../world/types.ts'
import type { Profile } from '../perception/run.ts'

export function gates(screen: boolean, away = false): Setup {
  const post = (x: number, width: number) => ({
    x,
    z: -1.1,
    y: 0,
    height: 2.82,
    width,
    depth: 0.14,
    loss: 30,
    finish: 'plaster' as const,
  })
  const door = (x: number) => ({
    ...post(x, 1.34),
    height: 2.4,
    finish: 'lattice' as const,
    open: true,
  })
  const panels: Setup['panels'] = [
    post(-2.31, 0.54),
    door(-1.37),
    { ...post(0, 1.4), finish: 'lattice' },
    door(1.37),
    post(2.31, 0.54),
  ]
  if (screen)
    panels.push({
      x: 0,
      z: 0.84,
      y: 0,
      width: 1.38,
      depth: 0.072,
      height: 1.96,
      loss: 4,
      finish: 'silk',
    })
  return {
    tables: [],
    cases: [],
    items: [],
    panels,
    people: [
      { id: 'observer', x: 0, z: 2.45, yaw: away ? 0 : Math.PI, gaze: { pitch: 0.108, yaw: 0 } },
      { id: 'guide', x: 0, z: 0, yaw: 0 },
    ],
  }
}

export const gateProfiles = new Map<string, Profile>([
  [
    'observer',
    {
      context: {
        goal: 'Reach the courtyard.',
        places: ['west passage', 'east passage'],
        memories: [],
      },
    },
  ],
  ['guide', { context: { goal: 'Give directions.', places: ['courtyard'], memories: [] } }],
])
// Facing each other, the speaker's left hand is to the listener's right.
export const pointingHand = (side: Hand) => (side === 'left' ? 'right' : 'left')
