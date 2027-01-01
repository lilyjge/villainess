import { studies, type Study } from './physical.ts'
import { workload } from './workload.ts'
import type { Person } from '../physical/schema.ts'

export const modes = ['assisted', 'off', 'joints'] as const satisfies ReadonlyArray<
  NonNullable<Person['balance']>
>

// Same build, initial pose, timing and input, separated along X. The bodies
// share the floor but need room even for a full lateral fall.
export function comparison(force?: 175 | 300): Study {
  const step = force === undefined
  return {
    fixture: {
      name: 'Balance · ' + (step ? 'step and stop' : force > 200 ? 'hard push' : 'chest push'),
      people: modes.map((balance, i) => ({ x: (i - 1) * 2.65, z: -2.45, balance })),
    },
    camera: { eye: [0, 2.85, 4.4], target: [0, 0.26, -2.45], aspect: 1.65 },
    commands: step
      ? modes.map((_, actor) => ({
          actor,
          at: 42,
          kind: 'step',
          forward: 0.2,
          left: 0,
          turn: 0,
          duration: 110,
        }))
      : [],
    disturbances: step
      ? []
      : modes.map((_, i) => ({
          body: 'p' + i + '_Chest',
          force: [0, 0, force],
          tick: 42,
          duration: 6,
        })),
    duration: 300,
    note: step
      ? 'Each body gets the same request to move 20 cm forward, then stop.'
      : 'Each chest receives ' + force + ' N forward for 0.1 s at tick 42.',
  }
}

export function recovery(): Study {
  return {
    fixture: {
      name: 'Balance · recovery',
      people: [-1.33, 1.33].map((x) => ({ x, z: -1, balance: 'joints' })),
    },
    camera: { eye: [0, 2.22, 4.4], target: [0, 0.37, -0.38], aspect: 1.72 },
    commands: [{ actor: 1, at: 0, kind: 'off', system: 'recovery', duration: 300 }],
    disturbances: [0, 1].map((i) => ({
      body: 'p' + i + '_Chest',
      force: [0, 0, 220],
      tick: 42,
      duration: 6,
    })),
    duration: 300,
    note: 'Both receive a 22 N·s push. Only the body on the left can take a recovery step.',
  }
}

// Reserved combination for evaluation. The arm stays extended during a
// diagonal step with a turn, on a less grippy floor.
export function combined(): Study {
  return {
    fixture: {
      name: 'Balance · reach and turn',
      people: [{ x: 0, z: 0, scale: 0.91, yaw: -1.11, balance: 'joints' }],
      floorMu: 0.44,
    },
    camera: { eye: [1.62, 1.5, 3.35], target: [-0.15, 0.65, 0] },
    commands: [
      {
        actor: 0,
        at: 5,
        kind: 'reach',
        side: 'R',
        wrist: [-0.225, 1.2, 0.35],
        fade: 39,
        duration: 315,
      },
      { actor: 0, at: 58, kind: 'step', forward: 0.33, left: -0.07, turn: 0.21, duration: 136 },
    ],
    disturbances: [],
    duration: 315,
    note: 'Hold the right arm out. Request 33 cm forward and 7 cm right with a 12° turn.',
  }
}

// Reuse the sustained-load benchmark. Keep going after the last timed
// step to capture late failures during settling.
export function returnTrip(): Study {
  const s = workload(1)
  s.duration = 780
  s.fixture.name = 'Balance · carry and return'
  s.fixture.people[0].balance = 'joints'
  s.note = 'Carry a loose load 26 cm left and back. Watch the tray after the feet stop.'
  s.camera = { eye: [3.7, 1.7, 2.18], target: [0.1, 0.76, 1.24] }
  return s
}

// Keep the original 54-study evidence set and its recording names intact.
export const labStudies = [
  ...studies,
  comparison(175),
  comparison(300),
  recovery(),
  comparison(),
  combined(),
  returnTrip(),
]
