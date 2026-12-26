// Optional rooms with no queued actions. Every inhabitant gets a turn.
import type { Trial } from './recordings.ts'
import type { Setup } from '../world/types.ts'
import { gates, gateProfiles } from './gates.ts'
import { greeting } from './greeting.ts'
import { desktop, paper, stone } from './reach.ts'

type Listening = 'direct' | 'account' | 'neither'
export type Social = { goals: string[] } & (
  | { task: 'gates' | 'bow'; screen: boolean }
  | { task: 'exchange'; paper?: boolean }
  | { task: 'promise'; hearing: Listening; red: boolean }
)

function exchange(sheet: boolean): Setup {
  const setup = desktop(sheet ? paper : stone)
  const item = setup.items[0]
  item.location = { owner: setup.people[0].id, hand: 'right' }
  item.anchor = { x: 0, y: 0, z: 0 }
  return setup
}

// The same desk turned across the gallery. Both people can see the parcel.
// A clerk beyond the partition has two different acoustic paths to the desk.
// Vary transmission independently of appearance or anyone's starting pose.
function desk(hearing: Listening, red: boolean): Setup {
  const setup = desktop({ ...stone, finish: undefined, color: red ? 0xbe2832 : 0x288258 })
  const [a, b] = setup.people
  Object.assign(a, { x: -0.475, z: -0.123, yaw: Math.PI / 2, voice: 'low' })
  Object.assign(b, { x: 0.475, z: 0.123, yaw: -Math.PI / 2, voice: 'high' })
  const table = setup.tables[0]
  ;[table.width, table.depth] = [table.depth, table.width]
  setup.people.push({
    id: 'listener',
    x: 0,
    z: 1.56,
    yaw: Math.PI,
    voice: 'alto',
    fabric: 0x91eee1,
  })
  for (const x of [-1.25, 1.25])
    setup.panels.push({
      x,
      y: 0,
      z: 0.85,
      width: 2.5,
      height: 2.6,
      depth: 0.05,
      finish: 'silk',
      loss: hearing === (x < 0 ? 'direct' : 'account') ? 1 : 60,
    })
  return setup
}

const voices = new Map([
  ['low', 'the courier'],
  ['high', 'the steward'],
  ['alto', 'the clerk'],
])

export function social(scene: Social): Trial {
  const setup =
    scene.task === 'promise'
      ? desk(scene.hearing, scene.red)
      : scene.task === 'exchange'
        ? exchange(!!scene.paper)
        : scene.task === 'gates'
          ? gates(scene.screen)
          : greeting(scene.screen)
  if (scene.goals.length !== setup.people.length) throw Error('Expected one goal per person')
  setup.people[1].fabric = 0xffbfab
  const profiles = new Map(
    setup.people.map(({ id }, i) => [
      id,
      {
        context: {
          goal: scene.goals[i],
          places: scene.task === 'gates' ? gateProfiles.get(id)!.context.places : [],
          memories: [],
        },
        familiar: scene.task === 'promise' ? voices : undefined,
      },
    ]),
  )
  return { title: 'Shared gallery', setup, profiles }
}
