// A layout supplies dimensions, bodies and known stopping points. Profiles
// are separate, so the same layout can run with unrelated people and goals.
import { validScale, type Build } from '../core/body.ts'
import { clearance, distance, type Point } from '../core/plan.ts'
import type { Room, Spawn, XYZ } from '../world/types.ts'
import { navigationFor } from '../world/geometry.ts'
import { furnishDoors, type NamedDoorway } from './doorway.ts'
import { furnishHalls, type Pavilion } from './pavilion.ts'
import type { Stay, SocialPreference } from '../perception/run.ts'
import { lesson, type Lesson } from './lesson.ts'
import type { Trial } from './recordings.ts'

export type Mark = Point & { yaw: number; pitch?: number; rest?: XYZ; passage?: boolean }
export type Setting = {
  title: string
  room: Room
  stations: Spawn[]
  places: Record<string, Mark>
  pavilions?: Pavilion[]
  doorways?: NamedDoorway[]
}
export type LocalSpeech = { greet?: string[]; acknowledge?: string[] }
export function localLines(speech: LocalSpeech): LocalSpeech | undefined {
  const result: LocalSpeech = {}
  const invalid = () => Error('Enter up to six different lines of 48 characters each per occasion.')
  if (
    !speech ||
    typeof speech !== 'object' ||
    Array.isArray(speech) ||
    Object.keys(speech).some((k) => k !== 'greet' && k !== 'acknowledge')
  )
    throw invalid()
  for (const key of ['greet', 'acknowledge'] as const) {
    const lines = speech[key]
    if (lines === undefined) continue
    if (
      !Array.isArray(lines) ||
      lines.length > 6 ||
      lines.some(
        (line) =>
          typeof line !== 'string' ||
          !line.trim() ||
          [...line.trim()].length > 48 ||
          /\p{Cc}/u.test(line),
      )
    )
      throw invalid()
    const trimmed = lines.map((line) => line.trim())
    if (new Set(trimmed).size !== lines.length) throw invalid()
    if (lines.length) result[key] = trimmed
  }
  if (result.greet || result.acknowledge) return result
}
export type Person = Build & {
  role: string
  identity: string
  goal: string
  familiar?: number[]
  callWords?: string[]
  knownPlaces?: string[]
  favourite?: string
  stays?: Stay[]
  socialPreference?: SocialPreference
  startAt?: string
  fabric?: number
  routine?: boolean
  joinWalks?: boolean
  localSpeech?: LocalSpeech
  lesson?: Lesson
}

function uniqueList<T>(a: T[], valid: (value: T) => boolean) {
  return Array.isArray(a) && a.every(valid) && a.length === new Set(a).size
}
export function profiles(data: Person[], capacity = 5): Person[] {
  if (!Array.isArray(data) || data.length < 1 || data.length > capacity)
    throw Error('Expected one to ' + capacity + ' residents.')
  return data.map((profile) => {
    const { role, identity, goal, familiar, knownPlaces, favourite, startAt, fabric, routine } =
      profile
    if (
      [role, identity, goal].some((s) => typeof s !== 'string' || !s.trim() || s.length > 900) ||
      role.length > 50
    )
      throw Error('Expected a short role, background and goal.')
    const result: Person = { role, identity, goal }
    const { callWords, stays } = profile
    if (profile.lesson !== undefined) result.lesson = lesson(profile.lesson)
    if (profile.localSpeech !== undefined) {
      const speech = localLines(profile.localSpeech)
      if (speech) result.localSpeech = speech
    }
    if (profile.socialPreference !== undefined) {
      if (profile.socialPreference !== 'company' && profile.socialPreference !== 'quiet')
        throw Error('Choose company, quiet or no preference.')
      result.socialPreference = profile.socialPreference
    }
    if (profile.joinWalks != null) {
      if (typeof profile.joinWalks !== 'boolean') throw Error('Expected a walking preference.')
      result.joinWalks = profile.joinWalks
    }
    if (stays != null) {
      const duration = (n: number) => Number.isSafeInteger(n) && n >= 1 && n <= 3600
      if (
        !Array.isArray(stays) ||
        stays.length > 100 ||
        stays.some(
          (s) =>
            !s ||
            typeof s.place !== 'string' ||
            s.place.length > 100 ||
            !s.place.trim() ||
            !duration(s.seconds) ||
            (s.againAfter !== undefined && !duration(s.againAfter)),
        ) ||
        new Set(stays.map((s) => s.place)).size !== stays.length
      )
        throw Error('Use each place once, with times from 1 to 3600 seconds.')
      if (stays.length)
        result.stays = stays.map(({ place, seconds, againAfter }) =>
          againAfter === undefined ? { place, seconds } : { place, seconds, againAfter },
        )
    }
    if (callWords != null) {
      if (
        !uniqueList(
          callWords,
          (w) =>
            typeof w === 'string' &&
            [...w].length <= 48 &&
            /^[\p{L}\p{M}\p{N}]+(?:[ '’-][\p{L}\p{M}\p{N}]+)*$/u.test(w),
        ) ||
        callWords.length > 6
      )
        throw Error('Use up to six different forms of address, each up to 48 characters.')
      result.callWords = [...callWords]
    }
    if (routine !== undefined && routine !== null) {
      if (typeof routine !== 'boolean') throw Error('Expected a local routine toggle.')
      result.routine = routine
    }
    if (favourite != null) {
      if (typeof favourite !== 'string' || !favourite.trim() || favourite.length > 100)
        throw Error('Expected a preferred place.')
      result.favourite = favourite
    }
    if (startAt != null) {
      if (typeof startAt !== 'string' || !startAt.trim() || startAt.length > 100)
        throw Error('Expected a named starting place.')
      result.startAt = startAt
    }
    if (profile.bodyScale != null) {
      if (!validScale(profile.bodyScale)) throw Error('Body size must be between 90% and 110%.')
      result.bodyScale = profile.bodyScale
    }
    if (fabric != null) {
      if (!Number.isInteger(fabric) || fabric < 0 || fabric > 0xffffff)
        throw Error('Expected a fabric colour between 0 and 16777215.')
      result.fabric = fabric
    }
    if (familiar != null) {
      if (!uniqueList(familiar, (i) => Number.isInteger(i) && i >= 0 && i < capacity))
        throw Error('Expected familiar voice indices.')
      result.familiar = [...familiar]
    }
    if (knownPlaces != null) {
      if (!uniqueList(knownPlaces, (s) => typeof s === 'string' && !!s.trim()))
        throw Error('Expected personal place names.')
      result.knownPlaces = [...knownPlaces]
    }
    return result
  })
}

// Keys and coordinates stay local. A person can refer only to names they
// already recognize. Unknown voices can still carry intelligible words.
export function populate(setting: Setting, residents: Person[]): Trial {
  const { title, room, stations, places } = furnishDoors(setting)
  if (
    typeof title !== 'string' ||
    !title.trim() ||
    !Array.isArray(stations) ||
    !places ||
    typeof places !== 'object' ||
    Array.isArray(places) ||
    !residents.length ||
    residents.length > stations.length
  )
    throw Error('Invalid layout or number of residents')
  const people = structuredClone(stations.slice(0, residents.length))
  const voices = people.map((p) => p.voice).filter(Boolean)
  if (new Set(voices).size !== voices.length) throw Error('Duplicate voice')
  if (room.floor && (room.canopies || room.courtBounds))
    throw Error('Use pavilions on a custom floor')
  const furnished = setting.pavilions ? furnishHalls(room, setting.pavilions) : room
  const nav = navigationFor(furnished)
  for (const [name, mark] of Object.entries(places))
    if (
      !name.trim() ||
      !mark ||
      ![mark.yaw, mark.pitch ?? 0, mark.x, mark.z].every(Number.isFinite) ||
      (mark.passage !== undefined && typeof mark.passage !== 'boolean') ||
      (mark.rest !== undefined &&
        (!mark.rest || ![mark.rest.x, mark.rest.y, mark.rest.z].every(Number.isFinite))) ||
      !nav.walkable(mark)
    )
      throw Error('Invalid stopping point: ' + name)
  // A placement choice changes the body, never its private knowledge.
  // Keep the station's id, voice, physical measurements and held items.
  for (const [index, person] of residents.entries()) {
    const p = people[index]
    if (person.bodyScale !== undefined) p.bodyScale = person.bodyScale
    if (person.fabric !== undefined) p.fabric = person.fabric
    if (person.startAt === undefined) continue
    if (!Object.hasOwn(places, person.startAt))
      throw Error('Unknown starting place for ' + person.role)
    const { x, z, yaw, pitch = 0.06 } = places[person.startAt]
    Object.assign(p, { x, z, yaw, gaze: { yaw: 0, pitch } })
  }
  for (let i = 0; i < people.length; i++)
    for (let j = 0; j < i; j++)
      if (
        (residents[i].startAt || residents[j].startAt) &&
        distance(people[i], people[j]) < 2 * clearance
      )
        throw Error(
          residents[j].role +
            ' and ' +
            residents[i].role +
            ' need more space. Choose another starting place.',
        )
  const setup = structuredClone({ ...furnished, people })
  const profiles = new Map(
    people.map((p, i) => {
      const person = residents[i]
      const known = person.knownPlaces ?? Object.keys(places)
      if (!known.every((name) => Object.hasOwn(places, name)))
        throw Error('Unknown place in personal background')
      if (person.favourite && !known.includes(person.favourite))
        throw Error('Choose a favourite among the places known to ' + person.role + '.')
      if (person.stays?.some((s) => !known.includes(s.place)))
        throw Error('Set local stays only at places known to ' + person.role + '.')
      if (
        person.lesson?.some(
          (step) =>
            'move' in step && step.move.action === 'walk' && !known.includes(step.move.place),
        )
      )
        throw Error('Use places known to ' + person.role + ' in their demonstration.')
      const familiar = new Map<string, string>()
      people.forEach((other, j) => {
        if (other.voice && (!person.familiar || person.familiar.includes(j)))
          familiar.set(other.voice, residents[j].role)
      })
      const destinations = Object.fromEntries(known.map((name) => [name, { ...places[name] }]))
      return [
        p.id,
        {
          context: { goal: person.goal, places: [...known], memories: [] },
          familiar,
          ...(person.callWords?.length ? { callWords: [...person.callWords] } : {}),
          ...(person.favourite ? { favourite: person.favourite } : {}),
          ...(person.socialPreference ? { socialPreference: person.socialPreference } : {}),
          ...(person.stays ? { stays: structuredClone(person.stays) } : {}),
          destinations,
        },
      ]
    }),
  )
  return { title, setup, profiles }
}
