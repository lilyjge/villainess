import { populate, profiles, type Mark, type Person, type Setting } from '../content/setting.ts'
import { doorway, screenPlaces } from '../content/doorway.ts'
import { gallery, outerCourt } from '../content/storage.ts'
import type { Trial } from '../content/recordings.ts'
import type { Panel, Room } from '../world/types.ts'
import cast from './court.json' with { type: 'json' }
import { hall } from '../core/plan.ts'
import { depth as hallDepth, type Pavilion } from '../content/pavilion.ts'

export { cast }
export type Resident = (typeof cast)[number]
export type { Mark }
const mark = (x: number, z: number, yaw = 0): Mark => ({ x, z, yaw })
const pi = Math.PI
export const places: Record<string, Mark> = {
  Chamber: mark(-4.6, 4.35, pi / 2),
  'Reception room': mark(-4.45, -2.5, pi / 2),
  Gallery: mark(-0.72, -2.1, 0),
  'Garden rail': mark(1.65, 1.9, pi / 2),
  Courtyard: mark(0.2, -6.45, pi),
  'Plum tree': mark(-2.5, -8.6, -pi / 2),
  'Moon gate': mark(1.68, -9.47, pi),
  'North walk': mark(2.9, -13.15, 0),
  'Gallery desk': { ...mark(1.157, 3.96, pi), pitch: 0.78 },
  'Chamber desk': { ...mark(-4.873, 2.44, pi), pitch: 0.78 },
}
const stations = [
  mark(-0.65, 0.05, pi - 0.2),
  mark(1.157, 3.96, pi),
  mark(-4.63, 3.75, pi / 2),
  mark(0.6, -4.65, 0.14),
  mark(1.67, -8.96, 0),
]
export const north: Pavilion = { x: 0, z: -16.12, bays: 5, facing: 'south' }
export const palacePlaces: Record<string, Mark> = {
  ...places,
  'North hall': mark(0, north.z - 2.46, 0),
  'North hall desk': { ...mark(2.63, north.z - 3.48, pi), pitch: 0.78 },
}
export const fabrics = [0xffffff, 0xa3f6bc, 0xffa2b1, 0xffdc8c, 0xd0a3ff]
const thresholds = [
  { name: 'Reception', z: -4.8 },
  { name: 'Chamber', z: 0.7 },
].map(({ name, z }) => ({
  name,
  z,
  ...doorway({
    x: -2.65,
    z: z + 2.75,
    facing: 'east',
    span: 5.5,
    opening: 1.6,
    height: 3.42,
    loss: 30,
  }),
}))
export const doorPlaces: Record<string, Mark> = Object.fromEntries(
  thresholds.flatMap(({ name, stops }) => screenPlaces(name, stops)),
)
export function wing(screens = false) {
  const panels: Panel[] = []
  // A pair of open doorways on four gallery bays. All wall segments
  // participate in routing, sound attenuation, reach and first-person views.
  for (const { z, panels: leaves } of thresholds) {
    panels.push({
      x: -4.46,
      z,
      y: 0,
      width: 3.66,
      height: 3.42,
      depth: 0.16,
      loss: 35,
      finish: 'plaster',
    })
    if (screens) panels.push(...structuredClone(leaves))
    else
      for (const side of [-1, 1])
        panels.push({
          x: -2.65,
          z: z + 2.75 + side * 1.775,
          y: 0,
          width: 0.16,
          height: 3.42,
          depth: 1.95,
          loss: 30,
          finish: 'lattice',
        })
  }
  return panels
}
export function court(
  residents: Person[] = cast,
  decorate = true,
  responsive = true,
  northHall = false,
  bench = false,
  screens = false,
): Trial {
  if (!residents.length || residents.length > stations.length)
    throw Error('Choose one to five residents')
  const table = (x: number, z: number) => ({
    x,
    z,
    y: 0,
    width: 1.12,
    height: 1.015,
    depth: 0.4,
  })
  const room: Room = {
    westRooms: screens ? 'screens' : true,
    ...(responsive ? { responsive: true } : {}),
    tables: [table(1.28, 3.42), table(-4.75, 1.9), table(-4.67, -3.85)],
    cases: [],
    panels: wing(screens),
    items: [
      { ...gallery.object, location: { at: { x: 1.28, y: 1.015, z: 3.54 } } },
      {
        ...outerCourt.object,
        location: { at: { x: -4.67, y: 1.015, z: -3.73 } },
      },
    ],
  }
  if (decorate) {
    // Reuse the approved silk panels along the western wall. Like any
    // screen they occupy floor space and block sight in both renderers.
    for (const z of [-2.05, 3.45]) {
      for (const offset of [-1.4, 0, 1.4])
        room.panels.push({
          x: -6.15,
          y: 0,
          z: z + offset,
          width: 0.09,
          depth: 1.37,
          height: 2.76,
          finish: offset === 0 ? 'silk' : 'lattice',
          loss: 7,
        })
    }
  }
  if (northHall) {
    room.courtBounds = { ...hall.bounds, far: north.z - hallDepth }
    for (const side of [-1, 1]) room.tables.push(table(2.75 * side, north.z - 4.02))
  }
  const landmarks = { ...(northHall ? palacePlaces : places), ...(screens ? doorPlaces : {}) }
  if (northHall && bench) {
    const mark = landmarks['North hall']
    const rest = { x: mark.x, y: 0.45, z: mark.z - 0.616 }
    room.tables.push({ x: rest.x, z: rest.z, y: 0, width: 1.65, depth: 0.48, height: rest.y })
    landmarks['North hall'] = { ...mark, rest }
  }
  return populate(
    {
      title: 'A day at court',
      room,
      places: landmarks,
      ...(northHall ? { pavilions: [north] } : {}),
      stations: stations.map((_, i) => ({
        id: 'resident-' + i,
        ...stations[i],
        voice: 'tone-' + i,
        fabric: fabrics[i],
        gaze: { yaw: 0, pitch: i === 1 ? 0.8 : 0.06 },
      })),
    },
    residents,
  )
}

type DayScene = {
  setting?: Setting
  residents: Person[]
  decorate?: boolean
  responsive?: boolean
  pacedSpeech?: boolean
  voiceMemory?: Room['voiceMemory']
  competingSpeech?: boolean
  turnTaking?: boolean
  socialGaze?: Room['socialGaze']
  passing?: Room['passing']
  timedOffers?: boolean
  balanced?: boolean
  planted?: boolean
  momentum?: boolean
  pivots?: boolean
  inertia?: boolean
  interoception?: boolean
  eyeHead?: boolean
  lowReach?: boolean
  leanReach?: boolean
  gatherSleeves?: boolean
  carryLoads?: boolean
  loadDynamics?: Room['loadDynamics']
  contactRoutes?: boolean
  followHand?: boolean
  dynamics?: boolean
  avoidance?: boolean
  northHall?: boolean
  bench?: boolean
  screens?: boolean
  joinery?: boolean
}
export function dayScene({
  setting,
  residents,
  decorate,
  responsive,
  pacedSpeech,
  voiceMemory,
  competingSpeech,
  turnTaking,
  socialGaze,
  passing,
  timedOffers,
  balanced,
  planted,
  momentum,
  pivots,
  inertia,
  interoception,
  eyeHead,
  lowReach,
  leanReach,
  gatherSleeves,
  carryLoads,
  loadDynamics,
  contactRoutes,
  followHand,
  dynamics,
  avoidance,
  northHall,
  bench,
  screens,
  joinery,
}: DayScene) {
  const cast = profiles(residents)
  if (setting && !setting.room?.floor) throw Error('A custom setting needs explicit floor bounds')
  const trial = setting
    ? populate(setting, cast)
    : court(cast, !!decorate, !!responsive, northHall, bench, screens)
  if (joinery) trial.setup.joinery = true
  if (pacedSpeech) trial.setup.pacedSpeech = true
  if (voiceMemory) trial.setup.voiceMemory = voiceMemory
  if (pacedSpeech && competingSpeech) trial.setup.competingSpeech = true
  if (turnTaking && trial.setup.competingSpeech) trial.setup.turnTaking = true
  if (socialGaze && trial.setup.responsive) trial.setup.socialGaze = socialGaze
  if (passing) trial.setup.passing = passing
  if (timedOffers) trial.setup.timedOffers = true
  if (balanced) trial.setup.balanced = true
  if (planted) trial.setup.planted = true
  if (momentum) trial.setup.momentum = true
  if (pivots) trial.setup.pivots = true
  if (inertia) trial.setup.inertia = true
  if (interoception) trial.setup.interoception = true
  if (eyeHead) trial.setup.eyeHead = true
  if (lowReach) trial.setup.lowReach = true
  if (leanReach) trial.setup.leanReach = true
  if (gatherSleeves) trial.setup.gatherSleeves = true
  if (carryLoads) trial.setup.carryLoads = true
  if (loadDynamics) trial.setup.loadDynamics = loadDynamics
  if (contactRoutes) trial.setup.contactRoutes = true
  if (followHand) trial.setup.followHand = true
  if (dynamics) trial.setup.dynamics = true
  if (avoidance) trial.setup.avoidance = true
  return trial
}
