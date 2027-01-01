import { freePlay, sit, studies, type Study } from './physical.ts'
import { detail, handStudies } from './manipulation.ts'
import { passageStudies } from './passage.ts'
import { cordStudies } from './cord.ts'
import { seamStudies } from './seams.ts'
import { temperatureStudies } from './temperature.ts'
import { pourStudies } from './pour.ts'
import { overheadStudies } from './overhead.ts'
import { targetStudies, roomStudies } from './operation.ts'
import { graspStudies } from './grasp.ts'
import { sharingStudies } from './sharing.ts'
import { workload } from './workload.ts'
import type { Person } from '../physical/schema.ts'

export const modes = ['assisted', 'off', 'joints'] as const satisfies ReadonlyArray<
  NonNullable<Person['balance']>
>

export const controllers = [...modes, 'delayed'] as const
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

function delayed(s: Study, name: string, delay = 1) {
  s.fixture.name = 'Feedback · ' + name
  for (const p of s.fixture.people) Object.assign(p, { balance: 'delayed', senseDelay: delay })
  s.note += ' Body feedback arrives ' + (delay === 1 ? 'one tick late.' : delay + ' ticks late.')
  return s
}
function latency(): Study {
  return {
    fixture: {
      name: 'Feedback · same push',
      people: [0, 1, 3, 12].map((senseDelay, i) => ({
        x: (i - 1.5) * 1.8,
        z: -1.4,
        balance: 'delayed',
        senseDelay,
      })),
    },
    commands: [],
    disturbances: [0, 1, 2, 3].map((i) => ({
      body: 'p' + i + '_Chest',
      force: [0, 0, 230],
      tick: 30,
      duration: 6,
    })),
    duration: 245,
    camera: { eye: [0, 2.25, 4.9], target: [0, 0.55, -0.72], aspect: 1.8 },
    note: 'Same 23 N·s forward push. From left, the balance signal is delayed by 0, 1, 3 and 12 ticks.',
  }
}
// Use the same standalone bodies here and in the measurements. A
// neighbouring fall in a comparison scene must not decide these outcomes.
function disturbance(x: number, z: number): Study {
  return {
    fixture: {
      name: 'Perturbation · ' + (x ? 'Side push' : 'Forward push') + ' · ' + (x || z) + ' N',
      people: [{ x: 0, z: 0, balance: 'joints' }],
    },
    commands: [],
    disturbances: [{ body: 'p0_Chest', force: [x, 0, z], tick: 30, duration: 6 }],
    duration: 245,
    note: 'The chest receives a six-tick push. Compare joint balance with delayed feedback.',
  }
}
function backpedal(): Study {
  return {
    fixture: { name: 'Perturbation · Backward step', people: [{ x: 0, z: 0, balance: 'joints' }] },
    commands: [{ kind: 'step', actor: 0, at: 30, duration: 165, left: 0, forward: -0.75, turn: 0 }],
    disturbances: [],
    duration: 400,
    note: 'Request a 75 cm backward walk in 2.75 seconds. Compare the landing at different rates.',
  }
}
export const feedbackCases = {
  reachTurn: combined,
  forward230N: () => disturbance(0, 230),
  lateral220N: () => disturbance(220, 0),
  forward300N: () => disturbance(0, 300),
  sitRise: sit,
  carry: returnTrip,
  backpedal,
}
function operate() {
  const s = freePlay()
  s.fixture.name = 'Free play · full controls'
  s.note =
    'Two bodies, two loose loads and no queued orders. Try a step, select an individual joint or use a coordinated grasp.'
  for (const p of s.fixture.people) Object.assign(p, detail, { balance: 'delayed', tighten: true })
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
  operate(),
  latency(),
  delayed(combined(), 'turn and reach'),
  delayed(combined(), 'late correction', 12),
  delayed(sit(), 'bench'),
  delayed(returnTrip(), 'carry and return'),
  ...handStudies,
  ...passageStudies,
  ...cordStudies,
  ...seamStudies,
  ...temperatureStudies,
  ...pourStudies,
  ...overheadStudies,
  ...targetStudies,
  ...roomStudies,
  ...sharingStudies,
  feedbackCases.forward230N(),
  feedbackCases.lateral220N(),
  feedbackCases.forward300N(),
  feedbackCases.backpedal(),
  ...graspStudies,
]
