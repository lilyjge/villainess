// A layout supplies dimensions, bodies and known stopping points. Profiles
// are separate, so the same layout can run with unrelated people and goals.
import type { Point } from '../core/plan.ts'
import type { Room, Spawn, XYZ } from '../world/types.ts'
import { navigationFor } from '../world/geometry.ts'
import { furnishHalls, type Pavilion } from './pavilion.ts'
import type { Trial } from './recordings.ts'

export type Mark = Point & { yaw: number; pitch?: number; rest?: XYZ }
export type Setting = {
  title: string
  room: Room
  stations: Spawn[]
  places: Record<string, Mark>
  pavilions?: Pavilion[]
}
export type Person = {
  role: string
  identity: string
  goal: string
  familiar?: number[]
  knownPlaces?: string[]
}

function uniqueList<T>(a: T[], valid: (value: T) => boolean) {
  return Array.isArray(a) && a.every(valid) && a.length === new Set(a).size
}
export function profiles(data: Person[], capacity = 5): Person[] {
  if (!Array.isArray(data) || data.length < 1 || data.length > capacity)
    throw Error('Expected one to ' + capacity + ' residents.')
  return data.map(({ role, identity, goal, familiar, knownPlaces }) => {
    if (
      [role, identity, goal].some((s) => typeof s !== 'string' || !s.trim() || s.length > 900) ||
      role.length > 50
    )
      throw Error('Expected a short role, background and goal.')
    const result: Person = { role, identity, goal }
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
  const { title, room, stations, places } = setting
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
      (mark.rest !== undefined &&
        (!mark.rest || ![mark.rest.x, mark.rest.y, mark.rest.z].every(Number.isFinite))) ||
      !nav.walkable(mark)
    )
      throw Error('Invalid stopping point: ' + name)
  const setup = structuredClone({ ...furnished, people })
  const profiles = new Map(
    people.map((p, i) => {
      const person = residents[i]
      const known = person.knownPlaces ?? Object.keys(places)
      if (!known.every((name) => Object.hasOwn(places, name)))
        throw Error('Unknown place in personal background')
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
          destinations,
        },
      ]
    }),
  )
  return { title, setup, profiles }
}
