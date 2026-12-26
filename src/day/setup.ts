import { eyeLevel, minScale, maxScale } from '../core/body.ts'
import qing from './qing.json' with { type: 'json' }
import { cast, dayScene, fabrics, palacePlaces, doorPlaces } from './room.ts'
import { furnishDoors } from '../content/doorway.ts'
import { profiles, localLines, type Person, type Setting } from '../content/setting.ts'
import { describeStep, lesson, type Lesson } from '../content/lesson.ts'
import { editStays } from './stays.ts'
import { World } from '../world/world.ts'

const places = { ...palacePlaces, ...doorPlaces }
export type Draft = { residents: Person[]; setting?: Setting }
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const which = el<HTMLSelectElement>('which')
const fields = ['name', 'identity', 'aim'].map((id) => el<HTMLInputElement>(id))
const count = el<HTMLInputElement>('count')
const routine = el<HTMLInputElement>('routine')
const calls = el<HTMLInputElement>('callWords')
const occasions = ['greet', 'acknowledge'] as const
const favourite = el<HTMLSelectElement>('favourite')
const startAt = el<HTMLSelectElement>('startAt')
const fabric = el<HTMLInputElement>('fabric')
const bodySize = el<HTMLInputElement>('bodySize')
bodySize.min = String(Math.round(minScale * 100))
bodySize.max = String(Math.round(maxScale * 100))
const resetSize = el<HTMLButtonElement>('resetSize')
function showSize(i: number) {
  const scale = draft[i].bodyScale ?? setting?.stations[i]?.bodyScale ?? 1
  bodySize.value = String(scale * 100)
  el<HTMLOutputElement>('measure').value =
    Number((scale * 100).toFixed(1)) + '% · eyes ' + Math.round(scale * eyeLevel * 100) + ' cm'
  resetSize.disabled = draft[i].bodyScale === undefined
}
const layoutFile = el<HTMLInputElement>('layoutFile')
const profileFile = el<HTMLInputElement>('profileFile')
let draft = profiles(cast)
let setting: Setting | undefined

// Draft data is detached from any running world and imported recording.
// Changing the selected person or their prior beliefs never rewrites a turn.
export function use(data: Person[], layout?: Setting) {
  draft = profiles(data)
  setting = layout
  const capacity = Math.min(draft.length, setting?.stations?.length ?? draft.length)
  count.max = count.value = String(capacity)
  count.dispatchEvent(new Event('input', { bubbles: true }))
  el('layoutName').textContent = layout ? 'Layout · ' + layout.title : 'Palace layout'
  edit(0)
}
el('ordinary').onclick = () => use(cast)
el('qing').onclick = () => use(qing)

function boxes<T>(
  id: string,
  choices: { text: string; key: T }[],
  selected: T[] | undefined,
  update: (values: T[]) => void,
) {
  const container = el(id)
  const inputs = choices.map(({ key, text }) => {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.checked = selected?.includes(key) ?? true
    input.onchange = () =>
      update(choices.filter((_, i) => inputs[i].input.checked).map((c) => c.key))
    const label = document.createElement('label')
    label.append(input, text)
    return { input, label }
  })
  container.replaceChildren(...inputs.map((c) => c.label))
  if (!inputs.length) container.textContent = 'None available'
}

export function rememberLesson(seat: number, steps: Lesson, previous: Draft) {
  const config = configuration()
  if (
    previous.setting !== config.setting ||
    JSON.stringify(previous.residents[seat]) !== JSON.stringify(config.residents[seat])
  )
    throw Error('The role or layout has changed. Start a new demonstration from Setup.')
  draft[seat].lesson = lesson(steps)
  edit(seat)
  return configuration()
}

el('forget').onclick = () => {
  const i = which.selectedIndex
  delete draft[i].lesson
  edit(i)
}

export function edit(seat: number) {
  const i = Math.min(seat, draft.length - 1)
  which.replaceChildren(...draft.map((p, index) => new Option(p.role, String(index))))
  which.value = String(i)
  const p = draft[i]
  el('lessonSteps').replaceChildren(
    ...(p.lesson ?? []).map((s) => {
      const row = document.createElement('li')
      row.textContent = describeStep(s)
      return row
    }),
  )
  el('exampleName').textContent = 'Local demonstration' + (p.lesson ? ' · ' + p.lesson.length : '')
  el('demonstrate').textContent = p.lesson ? 'Show a new example' : 'Demonstrate'
  el('forget').hidden = !p.lesson
  fields[0].value = p.role
  fields[1].value = p.identity
  fields[2].value = p.goal
  calls.value = p.callWords?.join(', ') ?? ''
  for (const key of occasions) {
    const field = el<HTMLTextAreaElement>(key)
    field.value = p.localSpeech?.[key]?.join('\n') ?? ''
    field.oninput = () => {
      const lines = field.value
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean)
      const speech = (p.localSpeech ??= {})
      if (lines.length) speech[key] = lines
      else delete speech[key]
      if (!Object.keys(speech).length) delete p.localSpeech
    }
  }
  routine.checked = p.routine === true
  el('roleEffect').hidden = !routine.checked
  const others = draft.map((person, key) => ({ text: person.role, key })).filter((c) => c.key !== i)
  boxes('familiar', others, p.familiar, (values) => (p.familiar = values))
  const names = Object.keys(setting ? furnishDoors(setting).places : places)
  startAt.replaceChildren(new Option('Assigned station', ''), ...names.map((n) => new Option(n, n)))
  if (p.startAt && !names.includes(p.startAt))
    startAt.add(new Option('Not in this layout · ' + p.startAt, p.startAt))
  startAt.value = p.startAt ?? ''
  showSize(i)
  const tint = p.fabric ?? (setting ? (setting.stations[i]?.fabric ?? 0xffffff) : fabrics[i])
  fabric.value = '#' + tint.toString(16).padStart(6, '0')
  el<HTMLButtonElement>('resetFabric').disabled = p.fabric === undefined
  const options = names.map((key) => ({ text: key, key }))
  const refresh = () => {
    const known = p.knownPlaces ?? names
    favourite.replaceChildren(
      new Option('No preference', ''),
      ...known.filter((n) => names.includes(n)).map((n) => new Option(n, n)),
    )
    if (p.favourite && (!names.includes(p.favourite) || !known.includes(p.favourite)))
      favourite.add(new Option('Unavailable · ' + p.favourite, p.favourite))
    favourite.value = p.favourite ?? ''
    editStays(
      p,
      known.filter((n) => names.includes(n)),
    )
  }
  boxes('knownPlaces', options, p.knownPlaces, (values) => {
    p.knownPlaces = values
    if (p.favourite && !values.includes(p.favourite)) delete p.favourite
    if (p.stays) p.stays = p.stays.filter((s) => values.includes(s.place))
    refresh()
  })
  refresh()
}

fields.forEach(
  (field, i) =>
    (field.oninput = () => {
      const p = draft[which.selectedIndex]
      p[(['role', 'identity', 'goal'] as const)[i]] = field.value
      if (!i) which.options[which.selectedIndex].text = field.value
    }),
)
which.onchange = () => edit(which.selectedIndex)
export function routineCount() {
  return draft.slice(0, count.valueAsNumber).filter((p) => p.routine).length
}
routine.oninput = () => {
  const p = draft[which.selectedIndex]
  if (routine.checked) p.routine = true
  else delete p.routine
  el('roleEffect').hidden = !routine.checked
  count.dispatchEvent(new Event('input', { bubbles: true }))
}
calls.oninput = () => {
  const person = draft[which.selectedIndex]
  const terms = calls.value
    .split(/[,，、]/u)
    .map((s) => s.trim())
    .filter(Boolean)
  if (terms.length) person.callWords = terms
  else delete person.callWords
}
favourite.onchange = () => {
  const p = draft[which.selectedIndex]
  if (favourite.value) p.favourite = favourite.value
  else delete p.favourite
}
startAt.onchange = () => {
  const p = draft[which.selectedIndex]
  if (startAt.value) p.startAt = startAt.value
  else delete p.startAt
}
bodySize.oninput = () => {
  const i = which.selectedIndex
  draft[i].bodyScale = bodySize.valueAsNumber / 100
  showSize(i)
}
resetSize.onclick = () => {
  delete draft[which.selectedIndex].bodyScale
  showSize(which.selectedIndex)
}
fabric.oninput = () => {
  draft[which.selectedIndex].fabric = Number.parseInt(fabric.value.slice(1), 16)
  el<HTMLButtonElement>('resetFabric').disabled = false
}
el('resetFabric').onclick = () => {
  delete draft[which.selectedIndex].fabric
  edit(which.selectedIndex)
}
el('allPlaces').onclick = () => {
  delete draft[which.selectedIndex].knownPlaces
  edit(which.selectedIndex)
}

el('pickCast').onclick = () => profileFile.click()
profileFile.onchange = async () => {
  const file = profileFile.files?.[0]
  if (!file) return
  try {
    use(JSON.parse(await file.text()), setting)
  } catch {
    alert('Choose a court.json file with one to five roles, backgrounds and private goals.')
  }
  profileFile.value = ''
}
el('pickLayout').onclick = () => layoutFile.click()
layoutFile.onchange = async () => {
  const file = layoutFile.files?.[0]
  if (!file) return
  try {
    const layout: Setting = JSON.parse(await file.text())
    if (!layout?.room?.floor) throw Error('Choose a layout with a floor plan.')
    const residents = profiles(cast.slice(0, layout.stations.length))
    new World(dayScene({ setting: layout, residents, lowReach: true }).setup)
    use(draft, layout)
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Could not read this layout.')
  }
  layoutFile.value = ''
}
el('resetLayout').onclick = () => use(draft)

function validCast(size: number) {
  const data = draft.slice(0, size)
  const invalid = data.findIndex((p) => [p.goal, p.identity, p.role].some((s) => !s.trim()))
  if (invalid >= 0) {
    edit(invalid)
    throw Error('Please complete all three fields.')
  }
  const mistake = data.findIndex((p) =>
    p.stays?.some((s) =>
      [s.seconds, s.againAfter].some(
        (n) => n !== undefined && (!Number.isInteger(n) || n < 1 || n > 3600),
      ),
    ),
  )
  if (mistake >= 0) {
    edit(mistake)
    el<HTMLDetailsElement>('stays').open = true
    throw Error('Use whole seconds from 1 to 3600 for local visits.')
  }
  for (const [seat, p] of data.entries()) {
    if (!p.localSpeech) continue
    try {
      localLines(p.localSpeech)
    } catch (e) {
      edit(seat)
      el<HTMLDetailsElement>('localSpeech').open = true
      throw e
    }
  }
  return profiles(data)
}
export function configuration(): Draft {
  const residents = validCast(count.valueAsNumber)
  const names = setting ? furnishDoors(setting).places : places
  const missing = residents.findIndex((p) => p.startAt && !Object.hasOwn(names, p.startAt))
  if (missing >= 0) {
    edit(missing)
    el<HTMLDetailsElement>('placement').open = true
    throw Error('Pick a starting place in this layout or use the assigned station.')
  }
  const invalid = residents.findIndex((p) => p.knownPlaces?.some((k) => !Object.hasOwn(names, k)))
  if (invalid >= 0) {
    edit(invalid)
    el<HTMLDetailsElement>('knowledge').open = true
    throw Error(
      'The selected resident knows places from another layout. Select their destinations for this layout or restore the original layout.',
    )
  }
  const unavailable = residents.findIndex(
    (p) =>
      p.favourite &&
      (!Object.hasOwn(names, p.favourite) ||
        (p.knownPlaces && !p.knownPlaces.includes(p.favourite))),
  )
  if (unavailable >= 0) {
    edit(unavailable)
    el<HTMLDetailsElement>('knowledge').open = true
    throw Error('Choose a favorite among this resident’s known places.')
  }
  const missingStop = residents.findIndex((p) =>
    p.stays?.some(
      (s) => !Object.hasOwn(names, s.place) || (p.knownPlaces && !p.knownPlaces.includes(s.place)),
    ),
  )
  if (missingStop >= 0) {
    edit(missingStop)
    el<HTMLDetailsElement>('stays').open = true
    throw Error('Remove unavailable visits for this layout or restore the original layout.')
  }
  const data = { residents, setting }
  new World(
    dayScene({
      ...data,
      decorate: true,
      responsive: true,
      northHall: true,
      bench: true,
      screens: true,
      lowReach: true,
      leanReach: true,
      gatherSleeves: true,
    }).setup,
  )
  return data
}
el('save').onclick = () => {
  try {
    const data = validCast(draft.length)
    const link = document.createElement('a')
    link.download = 'court.json'
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }),
    )
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  } catch (e) {
    alert(e instanceof Error ? e.message : 'Invalid cast')
  }
}
