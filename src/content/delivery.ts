import { desktop, stone } from './reach.ts'
import type { Trial } from './recordings.ts'
import type { World } from '../world/world.ts'
import type { Command, Voice } from '../world/types.ts'

export type Delivery = {
  task: 'delivery'
  interrupt: 'none' | 'before-grasp' | 'after-grasp' | 'before-release' | 'after-release'
  destination: 'clear' | 'blocked' | 'gone'
  alternate?: boolean
  covered?: boolean
}

const request: Voice = {
  text: 'Would you deliver the green parcel to me? Please set it on the table on your right while I am here.',
  volume: 'normal',
}
const greeting: Voice = {
  text: 'Excuse me! Could you greet our visitors now with a bow, then point to your left to show them the way?',
  volume: 'normal',
}

// Two adjacent desks within arm's reach. The recipient can walk away or
// occupy the receiving desk with an ordinary load. The caller is behind us.
export function desks(scene: Delivery): Trial {
  const setup = desktop(stone)
  const [actor, recipient] = setup.people
  actor.x = 0
  actor.gaze = { yaw: 0, pitch: 0.82 }
  recipient.x = 0.151
  recipient.fabric = 0xffbfab
  setup.people.push({ id: 'caller', x: -0.65, z: 1.32, yaw: Math.PI })
  const table = setup.tables[0]
  Object.assign(table, { x: -0.151, width: 0.24, depth: 0.22 })
  setup.tables.push({ ...table, x: 0.151 })
  setup.items[0].location = { at: { x: table.x, y: table.height, z: 0 } }
  if (scene.alternate) setup.items[0].color = 0xc74434
  if (scene.covered)
    setup.panels.push({
      x: -0.122,
      y: table.height,
      z: 0.107,
      width: 0.21,
      depth: 0.018,
      height: 0.3,
      loss: 1,
      finish: 'silk',
    })
  setup.items.push({
    id: 'tray',
    label: 'tray',
    width: 0.236,
    depth: 0.216,
    height: 0.08,
    grip: 0.07,
    kg: 0.6,
    color: 0xbf6a31,
    location: { owner: recipient.id, hand: 'left' },
  })
  return {
    title: 'Two desks',
    setup,
    profiles: new Map([
      [
        actor.id,
        {
          context: {
            goal: 'Spend a few moments in the gallery as I see fit.',
            places: [],
            memories: [],
          },
        },
      ],
    ]),
    inputs: [{ seat: 1, voice: request, steps: [] }],
  }
}

// One recorded intervention relative to the first matching physical attempt.
// This controls other bodies only. There is no intervention if she declines.
export function interruption(scene: Delivery) {
  let sent = false
  const action = scene.interrupt.endsWith('grasp') ? 'reach' : 'place'
  const age = scene.interrupt.startsWith('before') ? 40 : 90
  return (world: World) => {
    if (sent || scene.interrupt === 'none') return
    const [actor, recipient, caller] = world.state.people
    const a = actor.active
    if (a?.command.action !== action || world.state.tick + 1 - a.start !== age) return
    sent = true
    world.enqueue(caller.id, { action: 'speak', voice: greeting, ticks: 60 })
    const { x, height: y, z } = world.state.tables[1]
    const other: Command[] = []
    if (scene.destination === 'blocked')
      other.push({ action: 'place', hand: 'left', at: { x, y, z } })
    if (scene.destination === 'gone') other.push({ action: 'walk', to: { x: 2, z: -1.15 } })
    if (other.length) world.enqueue(recipient.id, ...other)
  }
}
