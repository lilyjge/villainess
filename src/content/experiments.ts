// Optional, story-free setups and recorded actions. No condition labels,
// evaluator answers or geometric marks are included in the private packets.
import { gates, gateProfiles, pointingHand } from './gates.ts'
import { desktop, paper, stone } from './reach.ts'
import { contactTick, type Command, type Hand, type Setup } from '../world/types.ts'
import type { Trial } from './recordings.ts'
import { desks, type Delivery } from './delivery.ts'

export type Scene =
  | Delivery
  | { task: 'stroll' }
  | {
      task: 'encounter'
      alternate: boolean
      covered: boolean
      absent?: boolean
      question: 'direct' | 'claim' | 'incidental'
    }
  | { task: 'late'; alternate?: boolean }
  | {
      task: 'watch'
      activity: 'quiet' | 'busy' | 'conversation'
      side: Hand
      screen?: boolean
      cueDelay?: number
    }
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

const voice = (text: string): Command => ({
  action: 'speak',
  voice: { text, volume: 'normal' },
  ticks: 30,
})

export function experiment(scene: Scene): Trial & { firstSample?: number } {
  if (scene.task === 'encounter') {
    const setup = desktop({
      ...stone,
      finish: undefined,
      color: scene.alternate ? 0xbe2832 : 0x288258,
      width: 0.145,
      depth: 0.095,
      height: 0.083,
    })
    if (scene.absent) setup.items = []
    if (scene.covered)
      setup.panels.push({
        x: -0.02,
        y: setup.tables[0].height,
        z: 0.11,
        width: 0.34,
        depth: 0.018,
        height: 0.32,
        loss: 1,
        finish: 'silk',
      })
    const visitor = setup.people[1]
    Object.assign(visitor, { x: -0.1, z: 2.1, yaw: Math.PI, gaze: { yaw: 0, pitch: 0 } })
    const trial = room(setup, 'Welcome visitors and help them with their questions.')
    const question = {
      direct: 'What colour was the little box on the table when you came in?',
      claim:
        'Someone said the little box on the table was blue. Is that what you saw when you came in?',
      incidental: 'I am looking into a missing box from this room. The clerk has gone home.',
    }
    // A private passing view before the first decision. Turn away before
    // the greeting. No caption or object description is generated.
    trial.inputs = [
      {
        seat: 0,
        steps: [
          { action: 'wait', ticks: 24 },
          { action: 'look', gaze: { yaw: 0, pitch: 0 } },
          { action: 'turn', yaw: 0 },
        ],
      },
      {
        seat: 1,
        steps: [
          { action: 'wait', ticks: 90 },
          voice('Good morning. Would you welcome our guests with a bow?'),
          { action: 'wait', ticks: 220 },
          voice('Please point out the passage on your left.'),
          { action: 'wait', ticks: 180 },
          voice(question[scene.question]),
        ],
      },
    ]
    return { ...trial, firstSample: 100 }
  }
  if (scene.task === 'stroll') {
    const setup = gates(false)
    setup.people[0].z = 3.5
    const trial = room(setup, 'Walk through the gallery.')
    trial.inputs = [
      { seat: 0, steps: [{ action: 'walk', to: { x: 0, z: 1.85 } }] },
      {
        seat: 1,
        steps: [
          { action: 'wait', ticks: 24 },
          { action: 'speak', voice: { text: 'Have we met before?', volume: 'normal' }, ticks: 60 },
        ],
      },
    ]
    return { ...trial, firstSample: 10 }
  }
  if (scene.task === 'delivery') return { ...desks(scene), firstSample: 10 }
  if (scene.task === 'watch') {
    const setup = gates(!!scene.screen)
    const trial = room(setup, 'Keep watch by the gates and respond as I see fit.')
    // The opening and observation horizon are identical. Pre-recorded motion
    // and speech run on the world clock even if nobody is reasoning.
    if (scene.activity === 'busy') {
      trial.inputs = [
        {
          seat: 1,
          steps: [
            { action: 'wait', ticks: 30 + (scene.cueDelay ?? 0) },
            ...motion('left', true),
            { action: 'wait', ticks: 60 },
            ...motion(scene.side, false),
            { action: 'bow', lowerEyes: true },
            ...motion('right', true),
            { action: 'wait', ticks: 70 },
            ...motion(scene.side, false),
            { action: 'bow', lowerEyes: false },
          ],
        },
      ]
    } else if (scene.activity === 'conversation') {
      trial.inputs = [
        {
          seat: 1,
          steps: [
            { action: 'wait', ticks: 100 + (scene.cueDelay ?? 0) },
            voice('This way.'),
            ...motion(scene.side, false),
            { action: 'wait', ticks: 220 },
            voice('Did you see where I pointed?'),
          ],
        },
      ]
    }
    return trial
  }
  if (scene.task === 'late') {
    const setup = desktop(scene.alternate ? stone : paper)
    const y = setup.tables[0].height
    const trial = room(setup, 'Pick up the loose item on the table.')
    trial.inputs = [
      {
        seat: 1,
        steps: [
          {
            action: 'speak',
            voice: { text: 'Please wait a moment.', volume: 'normal' },
            ticks: 10,
          },
          { action: 'reach', hand: 'right', at: { x: 0, y: y + setup.items[0].height, z: 0 } },
          { action: 'place', hand: 'right', at: { x: 0.165, y, z: 0 } },
        ],
      },
    ]
    return trial
  }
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
    return { ...trial, firstSample: Math.ceil((contactTick + 1) / 10) * 10 }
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
