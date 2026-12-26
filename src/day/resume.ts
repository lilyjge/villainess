// A private, playable continuation. This boundary takes only the present
// physical state and the original cast and layout. No future turns, model
// notes, histories, remote connection, or unfinished inference cross it.
import { profiles, type Person, type Setting } from '../content/setting.ts'
import { speed } from '../core/gait.ts'
import { atRestOnFoot } from '../core/walking.ts'
import { atEase } from '../world/effort.ts'
import type { State } from '../world/types.ts'
import { World } from '../world/world.ts'
import { Rounds } from './rounds.ts'

export type Start = { residents: Person[]; setting?: Setting; moment?: State }

export function localStart(cast: Person[], setting: Setting | undefined, current: State): Start {
  if (Boolean(setting) !== Boolean(current.floor))
    throw Error('This recording needs its original floor layout to continue.')
  if (cast.length !== current.people.length)
    throw Error('This recording has a different number of people.')
  const moment = structuredClone(current)
  // Earlier recordings used a single instantaneous speech event. All
  // words then already heard stay in the original. Future speech unfolds
  // normally. Leave any existing grip, movement or utterance in progress.
  moment.responsive = true
  // Preparing words is a private intention. Keep speech already started.
  for (const p of moment.people) delete p.prepared
  moment.pacedSpeech = true
  moment.competingSpeech = true
  moment.voiceMemory = true
  moment.passing = 'adaptive'
  moment.timedOffers = true
  moment.lowReach = true
  moment.leanReach = true
  moment.gatherSleeves = true
  moment.followHand = true
  moment.dynamics = true
  moment.avoidance = true
  if (!moment.momentum) {
    moment.momentum = true
    for (const p of moment.people) {
      // Old archives lack a measured velocity. Estimate a moving
      // start only on an active, unobstructed walk.
      const walking =
        p.active?.command.action === 'walk' && p.active.path.length && !p.active.blocked
      p.velocity = walking
        ? {
            x: Math.sin(p.yaw) * speed * p.motion,
            z: Math.cos(p.yaw) * speed * p.motion,
          }
        : atRestOnFoot()
    }
  }
  if (!moment.pivots) {
    // Legacy recordings saved only an animation signal for turning.
    // Keep the recorded heading and build a physical rate from rest.
    moment.pivots = true
    for (const p of moment.people) p.spin = 0
  }
  moment.contactRoutes = true
  moment.carryLoads = true
  moment.loadDynamics = 'impacts'
  if (!moment.interoception) {
    moment.interoception = true
    for (const p of moment.people) p.work = atEase()
  }
  return { residents: profiles(cast), setting: structuredClone(setting), moment }
}

export function playLocally(start?: Start) {
  if (!start?.moment) return new Rounds(start?.residents, 109, start?.setting)
  const { residents, setting, moment } = start
  const hall = !!moment.courtBounds && !!moment.canopies?.length
  const seat = hall && moment.tables.some((t) => t.height >= 0.4 && t.height <= 0.51)
  const screens = moment.westRooms === 'screens'
  // A saved moment can already include part or all of an example.
  // Resuming it must never start the first movement a second time.
  const next = residents.map(({ lesson, ...resident }) => resident)
  const run = new Rounds(next, 109, setting, hall, seat, screens)
  const previous = run.world.state.people
  // An id is meaningful for ownership only inside this particular room.
  if (previous.some((p, i) => p.id !== moment.people[i].id || p.voice !== moment.people[i].voice))
    throw Error('The recorded residents no longer match the layout.')
  run.world = new World({ state: moment, events: [] })
  return run
}
