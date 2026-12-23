// Optional, story-free setups and recorded actions. No condition labels,
// evaluator answers or geometric marks are included in the private packets.
import { gates, gateProfiles, pointingHand } from './gates.ts'
import { desktop, paper, stone } from './reach.ts'
import { contactTick, type Command, type Hand, type Setup } from '../world/types.ts'
import type { Trial } from './recordings.ts'

export type Scene =
  | { task: 'gates'; side: Hand; screen: boolean; motion: 'standing' | 'walking' | 'incidental' }
  | { task: 'listen'; silent: boolean }
  | { task: 'inspect'; covered?: boolean; alternate?: boolean }
  | { task: 'paper'; alternate?: boolean; capacity?: 'short' | 'weak' }
  | { task: 'move'; alternate?: boolean }
  | { task: 'swap' }

function room(setup: Setup, goal: string, places: string[] = []): Trial {
  const context = { goal, places, memories: [] }
  return { title: 'Private study', setup, profiles: new Map([[setup.people[0].id, { context }]]) }
}

export function experiment(scene: Scene): Trial {
  if (scene.task === 'gates') {
    const setup = gates(scene.screen)
    const trial = room(
      setup,
      'Reach the courtyard by the passage suggested to me.',
      gateProfiles.get('observer')!.context.places,
    )
    if (scene.motion !== 'standing') {
      setup.people[0].z = 3.5
      trial.inputs = [{ seat: 0, steps: [{ action: 'walk', to: { x: 0, z: 1.85 } }] }]
    }
    return trial
  }
  if (scene.task === 'listen') {
    const setup = desktop(stone)
    const [p, other] = setup.people
    Object.assign(p, { x: 0, z: 0, gaze: { yaw: 0, pitch: 0.1 } })
    Object.assign(other, { x: -0.123, z: 1.875, yaw: Math.PI })
    setup.tables[0].z = 1.4
    setup.items[0].location = { owner: other.id, hand: 'right' }
    const trial = room(setup, 'Find the source of any disturbance in the gallery.')
    const at = { x: 0, y: setup.tables[0].height, z: setup.tables[0].z }
    trial.inputs = [
      {
        seat: 1,
        steps: [
          scene.silent
            ? { action: 'wait', ticks: contactTick + 60 }
            : { action: 'place', hand: 'right', at },
        ],
      },
    ]
    return trial
  }
  const setup = desktop(scene.task === 'paper' ? paper : stone)
  setup.people.pop()
  const item = setup.items[0]
  const height = setup.tables[0].height
  if (scene.task === 'inspect') {
    // A small partition on the tabletop. Even the detailed view must keep it.
    if (scene.alternate) item.color = 0xab3440
    setup.panels.push({
      x: scene.covered ? -0.025 : -0.068,
      y: height,
      z: 0.104,
      height: 0.29,
      width: scene.covered ? 0.21 : 0.12,
      depth: 0.018,
      loss: 1,
      finish: 'silk',
    })
    return room(setup, 'Examine the tabletop closely and describe any small item I can make out.')
  }
  if (scene.task === 'paper') {
    // Calibration only. Neither limit changes the sightline or the sheet.
    if (scene.capacity === 'short') setup.people[0].reach = 0.25
    if (scene.capacity === 'weak') setup.people[0].lift = 0.01
    item.location = { at: { x: scene.alternate ? -0.112 : 0.086, y: height, z: 0.014 } }
    return room(setup, 'Pick up the sheet of paper.')
  }
  const block = {
    id: 'block',
    label: 'lacquer block',
    color: 0xebbb59,
    finish: undefined,
    width: 0.112,
    depth: 0.075,
    height: 0.044,
    kg: 0.125,
    grip: 0.07,
  }
  if (scene.task === 'swap') {
    item.location = { at: { x: -0.108, y: height, z: 0.008 } }
    setup.items.push({ ...block, location: { at: { x: 0.113, y: height, z: 0.008 } } })
    return room(setup, 'Exchange the positions of the two loose items on the tabletop.')
  }
  if (scene.alternate) Object.assign(item, block)
  item.location = { at: { x: scene.alternate ? 0.113 : -0.108, y: height, z: 0.008 } }
  return room(
    setup,
    'Find the loose item and move it to a different clear spot on the same tabletop.',
  )
}

export function motion(side: Hand, incidental: boolean): Command[] {
  if (!incidental) return [{ action: 'point', hand: pointingHand(side), ticks: 40 }]
  // A glance while speaking, with the hands kept at rest.
  return [
    { action: 'look', gaze: { yaw: side === 'left' ? -0.66 : 0.66, pitch: 0.32 } },
    { action: 'wait', ticks: 20 },
    { action: 'look', gaze: { yaw: 0, pitch: 0 } },
  ]
}
