import { palace } from './palace.ts'
// Optional starting rooms and recorded inputs. The viewer also accepts a
// caller's Setup with no cues, profiles, camera marks or story.
import { gallery, outerCourt, storage } from './storage.ts'
import { gateProfiles, gates, pointingHand } from './gates.ts'
import { conversation, listeners, speakingProfiles } from './voices.ts'
import { greeting } from './greeting.ts'
import { desktop, stone } from './reach.ts'
import type { Command, Hand, Setup, Voice } from '../world/types.ts'
import type { Profile } from '../perception/run.ts'

export type Trial = {
  title: string
  setup: Setup
  profiles?: Map<string, Profile>
  inputs?: { seat: number; steps: Command[]; voice?: Voice }[]
  stop?: number
  view?: { height: number; yaw: number; tilt: number }
}

const rose = 0xffa89d
function errand(data: typeof gallery, title: string): Trial {
  const { setup, putAway, look } = storage(data)
  const [first, second] = setup.people
  second.yaw = Math.atan2(first.x - second.x, first.z - second.z)
  second.fabric = rose
  return {
    title,
    setup,
    profiles: new Map([
      [
        first.id,
        {
          context: {
            goal: 'Put away the ' + data.object.label + '.',
            places: ['table', 'case'],
            memories: [],
          },
        },
      ],
      [second.id, { context: { goal: 'Look in the case.', places: ['case'], memories: [] } }],
    ]),
    inputs: [
      { seat: 0, steps: putAway },
      { seat: 1, steps: [{ action: 'wait', ticks: 1320 }, ...look] },
    ],
    stop: 2100,
    view: { height: 3.15, yaw: 2.55, tilt: 0.28 },
  }
}

function passage(side: Hand, screened: boolean): Trial {
  const setup = gates(screened)
  setup.people[0].fabric = rose
  return {
    title: 'Two gates · ' + side + (screened ? ' behind silk' : ' in view'),
    setup,
    profiles: gateProfiles,
    inputs: [
      {
        seat: 1,
        steps: [{ action: 'point', hand: pointingHand(side), ticks: 40 }],
        voice: { text: 'This way.', volume: 'normal' },
      },
    ],
    stop: 70,
    view: { height: 3.15, yaw: 1.05, tilt: 0.21 },
  }
}
function bow(masked: boolean, lowerEyes: boolean): Trial {
  const setup = greeting(masked)
  setup.people[0].fabric = rose
  return {
    title: 'Bow · ' + (lowerEyes ? 'eyes lowered' : 'eyes up') + (masked ? ' behind silk' : ''),
    setup,
    inputs: [
      {
        seat: 1,
        steps: [{ action: 'bow', lowerEyes }],
        voice: { text: 'Good morning.', volume: 'normal' },
      },
    ],
    stop: 180,
    view: { height: 2.65, yaw: 1.19, tilt: 0.11 },
  }
}
function table(title: string, contest: boolean): Trial {
  const setup = desktop(contest ? stone : undefined)
  setup.people[1].fabric = rose
  const item = setup.items[0]
  const at = { x: 0, y: setup.tables[0].height + item.height, z: 0 }
  return {
    title,
    setup,
    inputs: contest
      ? setup.people.map((_, seat) => ({ seat, steps: [{ action: 'reach', hand: 'right', at }] }))
      : [],
    stop: contest ? 160 : undefined,
    view: { height: 2.7, yaw: 1.35, tilt: 0.22 },
  }
}
const free = errand(gallery, 'Gallery · free play')
export const trials: Trial[] = [
  { title: free.title, setup: free.setup, view: free.view },
  errand(gallery, 'Gallery · folded fan'),
  {
    ...errand(outerCourt, 'Courtyard · jade seal'),
    view: { height: 5.45, yaw: -0.13, tilt: 0.52 },
  },
  passage('left', false),
  passage('right', false),
  passage('left', true),
  passage('right', true),
  bow(false, true),
  bow(false, false),
  bow(true, true),
  bow(true, false),
  table('Table · reach for paper', false),
  table('Table · simultaneous reach', true),
  {
    title: 'Gallery · three listeners',
    setup: listeners,
    profiles: speakingProfiles,
    inputs: [{ seat: 3, steps: conversation }],
    view: { height: 5.55, yaw: 1.36, tilt: 0.33 },
    stop: 430,
  },
  {
    title: 'Palace · physical free play',
    setup: palace(),
    view: { height: 3.15, yaw: 2.44, tilt: 0.24 },
  },
]
