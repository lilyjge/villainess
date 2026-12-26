import type { State, Hand, Voice } from '../world/types.ts'
import type { Eyes } from '../perception/eyes.ts'
import type { UV } from '../perception/projection.ts'
import { aimAt, type Practice, type Target } from './practice.ts'
import { describeStep, maxSteps } from '../content/lesson.ts'
import { direction } from './steering.ts'

const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const select = (id: string) => el<HTMLSelectElement>(id)
const field = (id: string) => el<HTMLInputElement>(id)
const hand = () => select('handSide').value as Hand
const tool = () => select('aimMode').value as Target['action']
const speech = el<HTMLFormElement>('speech')
const help: Record<Target['action'], string> = {
  walk: 'Tap a floor to walk · Drag the view to look around',
  follow: 'Tap a visible detail to follow for up to 12 seconds · X to stop',
  approach: 'Choose a visible point to approach and face',
  look: 'Choose where to look · Drag to adjust your gaze',
  point: 'Indicate a visible point with the selected hand',
  sit: 'Tap the top of a low bench within two metres',
  reach: 'Tap a nearby item with a free hand',
  place: 'Tap the spot where the item should rest',
  accept: 'Tap an object someone is holding out to you',
  slide: 'Tap a reachable part of a load or sliding panel',
  strike: 'Tap a nearby surface to make contact with the chosen hand',
  open: 'Tap a nearby lid or door',
  close: 'Tap a nearby lid or door',
  write: 'Hold a writing tool and tap the centre of the line',
}

function target(): Target | null {
  const action = tool()
  switch (action) {
    case 'follow': {
      const gap = select('followGap').value
      return gap === 'beside' ? { action, gap: 'beside' } : { action, gap: Number(gap) }
    }
    case 'approach':
      return { action, shortOf: Number(select('standOff').value) }
    case 'walk':
    case 'look':
    case 'sit':
      return { action }
    case 'strike':
      return {
        action,
        limb: select('limb').value as 'hand' | 'foot',
        side: hand(),
        power: Number(select('force').value),
      }
    case 'slide': {
      const d = Number(select('travel').value)
      const shifts: Record<string, [number, number]> = {
        left: [d, 0],
        right: [-d, 0],
        near: [0, -d],
        away: [0, d],
      }
      return { action, hand: hand(), shift: shifts[select('stroke').value] }
    }
    case 'write': {
      const text = field('letters').value.trim()
      if (!text) {
        field('letters').focus()
        return null
      }
      return { action, hand: hand(), text, size: Number(select('letterSize').value) }
    }
    default:
      return { action, hand: hand() }
  }
}
function speak(on: boolean) {
  speech.hidden = !on
  el('speak').setAttribute('aria-pressed', String(on))
  if (on) field('say').focus()
  else field('say').blur()
}
function ready() {
  const action = tool()
  el('setWrite').hidden = action !== 'write'
  el('setSlide').hidden = action !== 'slide'
  el('setGap').hidden = action !== 'follow'
  el('setApproach').hidden = action !== 'approach'
  el('setStrike').hidden = action !== 'strike'
  const foot = action === 'strike' && select('limb').value === 'foot'
  select('handSide').setAttribute('aria-label', foot ? 'Foot' : 'Hand')
  el('direction').textContent = foot
    ? 'Look down and tap a low point within half a metre'
    : help[action]
}
type Drag = {
  pointer: number
  x: number
  y: number
  yaw: number
  pitch: number
  tick: number
  moved: boolean
}

// Local human input is intentionally independent of the host connection.
// Going back to the spectator hands this role back to its local routine.
export function direct(current: () => Practice | undefined, state: () => State, eyes: () => Eyes) {
  let drag: Drag | undefined
  const use = (input: Parameters<Practice['use']>[0]) => current()?.use(input)
  const turn = (by: number) => use({ action: 'turn', by })
  const center = el('centerEyes')
  const ahead = () => use({ action: 'look', yaw: 0, pitch: 0.055 })
  center.onclick = ahead
  const held = (e: PointerEvent) => {
    const seat = current()?.seat
    if (
      seat === undefined ||
      e.button !== 0 ||
      !e.isPrimary ||
      el('sight').hidden ||
      document.querySelector('main')?.hidden
    )
      return
    const p = state().people[seat]
    el('sight').setPointerCapture(e.pointerId)
    drag = { x: e.clientX, y: e.clientY, pointer: e.pointerId, ...p.gaze, moved: false, tick: -10 }
  }
  function adjust(e: PointerEvent, final = false) {
    if (drag?.pointer !== e.pointerId) return
    const dx = e.clientX - drag.x,
      dy = e.clientY - drag.y
    drag.moved ||= Math.hypot(dx, dy) > 6
    if (!drag.moved || (!final && state().tick - drag.tick < 5)) return
    const scale = 1.1 / Math.min(innerWidth / 1.6, innerHeight)
    drag.tick = state().tick
    use({ action: 'look', yaw: drag.yaw - dx * scale, pitch: drag.pitch + dy * scale })
  }
  function released(e: PointerEvent) {
    if (drag?.pointer !== e.pointerId) return
    adjust(e, true)
    const clicked = !drag.moved
    drag = undefined
    if (!clicked) return
    const canvas = eyes().renderer.domElement
    const r = canvas.getBoundingClientRect()
    const uv: UV | null = aimAt(
      e.clientX - r.left,
      e.clientY - r.top,
      r.width,
      r.height,
      canvas.width / canvas.height,
    )
    const request = target()
    if (uv && request) current()?.point(eyes(), uv, request)
  }
  function join(seat: number | undefined, keepMotion = false) {
    drag = undefined
    const guide = current()
    const active = seat !== undefined && !!guide
    guide?.guide(seat, keepMotion)
    const card = el('practice')
    el('showing').hidden = true
    el('leave').textContent = 'Watch'
    select('aimMode').querySelector<HTMLOptionElement>('[value="follow"]')!.disabled = false
    card.hidden = !active
    document.querySelector('main')!.classList.toggle('guiding', active)
    el('guide').setAttribute('aria-pressed', String(active))
    el('guide').querySelector('span')!.textContent = active ? 'Watch' : 'Take part'
    el('guide').title = active ? 'Return to spectator (G)' : 'Take part in local routines (G)'
    speak(false)
    field('say').value = field('letters').value = ''
    document.getElementById('sight')?.classList.toggle('active', active)
    if (!active) return
    select('aimMode').value = 'walk'
    select('handSide').value = 'right'
    select('volume').value = 'normal'
    el('destinations').replaceChildren(
      ...guide.places.map((name) => new Option(name, 'go:' + name)),
    )
    const canvas = eyes().renderer.domElement
    canvas.classList.add('active')
    canvas.onpointerdown = held
    canvas.onpointermove = (e) => adjust(e)
    canvas.onpointerup = released
    canvas.onlostpointercapture = () => {
      drag = undefined
    }
    ready()
  }
  el('halt').onclick = () => use({ action: 'stop' })
  el('speak').onclick = () => speak(speech.hidden)
  el('leave').onclick = () => el('guide').click()
  speech.onsubmit = (e) => {
    e.preventDefault()
    const words = field('say')
    if (
      use({
        action: 'speak',
        speech: { text: words.value.trim(), volume: select('volume').value as Voice['volume'] },
      })
    ) {
      words.value = ''
      speak(false)
    }
  }
  select('aimMode').onchange = () => {
    ready()
    select('aimMode').blur()
    if (tool() === 'write') field('letters').focus()
  }
  select('limb').onchange = ready
  const motion = select('motion')
  motion.onchange = () => {
    const action = motion.value
    motion.value = ''
    motion.blur()
    switch (action) {
      case 'step-left':
      case 'step-right':
      case 'step-back':
      case 'step-forward':
        use({
          action: 'step',
          left: action === 'step-left' ? 0.36 : action === 'step-right' ? -0.36 : 0,
          forward: action === 'step-forward' ? 0.36 : action === 'step-back' ? -0.36 : 0,
        })
        break
      case 'left':
        turn(Math.PI / 4)
        break
      case 'right':
        turn(-Math.PI / 4)
        break
      case 'back':
        turn(Math.PI)
        break
      case 'ahead':
      case 'down':
        use({ action: 'look', yaw: 0, pitch: action === 'ahead' ? 0.055 : 0.94 })
        break
      case 'wait':
      case 'nod':
      case 'shake':
      case 'smile':
      case 'bow':
      case 'stand':
        use({ action })
        break
      case 'drop':
      case 'toss':
      case 'throw':
        use({
          action: 'release',
          side: hand(),
          power: action === 'drop' ? 0 : action === 'toss' ? 0.25 : 1,
        })
        break
      case 'switch':
      case 'offer':
        use({ action, hand: hand() })
        break
      default:
        if (action.startsWith('go:')) use({ action: 'walk', place: action.slice(3) })
    }
  }
  window.addEventListener('keyup', (e) => {
    const k = e.key.toLowerCase()
    if (direction(k)) current()?.key(k, false)
  })
  const release = () => current()?.dropKeys()
  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release()
  })
  document.addEventListener('focusin', (e) => {
    if (
      e.target instanceof HTMLElement &&
      e.target.matches('input,select,textarea,[contenteditable]')
    )
      release()
  })
  function key(key: string, hold = false) {
    const guide = current()
    if (guide?.seat === undefined) return false
    const k = key.toLowerCase()
    if (direction(k)) {
      guide.key(k, true, hold)
      return true
    }
    switch (key) {
      case 'Enter':
        speak(true)
        break
      case 'Escape':
        if (!speech.hidden) speak(false)
        else el('guide').click()
        break
      case 'c':
        ahead()
        break
      case 'x':
        use({ action: 'stop' })
        break
      default:
        return false
    }
    return true
  }
  return {
    key,
    join,
    teaching() {
      el('showing').hidden = false
      el('leave').textContent = 'Discard'
      select('aimMode').querySelector<HTMLOptionElement>('[value="follow"]')!.disabled = true
    },
    refresh() {
      const guide = current()
      if (guide?.seat === undefined) return
      const yaw = state().people[guide.seat].gaze.yaw
      const body = yaw < 0 ? '↖ Look ahead' : 'Look ahead ↗'
      const visible = Math.abs(yaw) > 0.205
      if (center.hidden === visible) center.hidden = !visible
      if (visible && center.textContent !== body) center.textContent = body
      const switched = guide.takeHandChange()
      if (switched) select('handSide').value = switched
      if (guide.example) {
        const { steps, ended } = guide.example
        const recent = steps.at(-1)
        const label = ended
          ? ended + ' · ' + steps.length + ' kept'
          : steps.length +
            '/' +
            maxSteps +
            ' · ' +
            (recent ? describeStep(recent) : 'Show one step at a time')
        if (el('showingState').textContent !== label) el('showingState').textContent = label
        el<HTMLButtonElement>('tryLesson').disabled = !guide.canTry
      }
      const text = guide.status
      if (el('guideState').textContent !== text) el('guideState').textContent = text
    },
  }
}
