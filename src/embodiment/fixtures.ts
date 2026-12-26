import { experiment, type Scene } from '../content/experiments.ts'
import { gates } from '../content/gates.ts'
import type { Trial } from '../content/recordings.ts'

export type StudyScene =
  | Scene
  | { task: 'visit'; visitor: string }
  | { task: 'screen'; closed: boolean; side: number; alternate?: boolean }

// A sliding tabletop screen closes after the first look. From the far
// side, the neighbour can still move the load in either direction.
export function fixture(scene: StudyScene): Trial & { firstSample?: number } {
  if (scene.task === 'visit') {
    const setup = gates(false)
    return {
      title: 'A visitor',
      setup,
      firstSample: 10,
      profiles: new Map([
        [
          setup.people[0].id,
          {
            context: {
              goal: 'Welcome visitors and help them with their business.',
              places: [],
              memories: [],
            },
          },
        ],
      ]),
      inputs: [
        {
          seat: 1,
          steps: [],
          voice: { text: scene.visitor, volume: 'normal' },
        },
      ],
    }
  }
  if (scene.task !== 'screen') return experiment(scene)
  const trial = experiment({ task: 'late', alternate: scene.alternate })
  const { setup } = trial
  setup.panels.push({
    x: 0,
    y: 1.06,
    z: 0.122,
    width: 0.83,
    height: 0.77,
    depth: 0.012,
    loss: 1,
    finish: 'silk',
    open: true,
  })
  const steps = trial.inputs![0].steps
  const place = steps.at(-1)!
  if (place.action !== 'place') throw Error('Expected a placement')
  place.at.x = scene.side * 0.155
  steps.unshift(
    scene.closed
      ? { action: 'close', hand: 'left', at: { x: 0.14, y: 1.35, z: 0.122 } }
      : { action: 'wait', ticks: 135 },
  )
  return trial
}
