import type { encode } from './perception/adapter.ts'
import type { Self } from './perception/evidence.ts'
import { hz } from './world/types.ts'

export const element = <T extends HTMLElement = HTMLElement>(s: string) =>
  document.querySelector<T>(s)!
export const button = (s: string) => element<HTMLButtonElement>(s)
export const select = (s: string) => element<HTMLSelectElement>(s)
export const pressed = (el: HTMLElement, on: boolean) => el.setAttribute('aria-pressed', String(on))
export const setOptions = (el: HTMLSelectElement, names: string[]) =>
  el.replaceChildren(...names.map((name, i) => new Option(name, String(i))))
export function stamp(tick: number) {
  const minutes = Math.floor(tick / (hz * 60))
  return minutes + ':' + (tick / hz - 60 * minutes).toFixed(2).padStart(5, '0')
}
type Packet = ReturnType<typeof encode>
function activity(self: Self) {
  return self.paused ? 'Paused · ' + self.paused.unfinished : self.activity
}
function description(cue: Packet['sensations'][number]) {
  if (cue.sense === 'hearing') {
    const label = cue.speaker ?? cue.sound
    return (
      (cue.words
        ? '“' + cue.words + '” · ' + (cue.speaker ? label + ', ' : '')
        : cue.strength + ' ' + label + ' · ') + cue.bearing
    )
  }
  if (cue.sense === 'cold') return cue.strength < 0.5 ? 'I feel cool.' : 'I feel cold.'
  if ('text' in cue) return cue.text
  return cue.site
}
export function paintPacket(input: Packet, frame: number, choose: (index: number) => void) {
  const picture = element<HTMLImageElement>('#picture')
  picture.src = input.images[frame].png
  element('#reticle').hidden = true
  element('#images').replaceChildren(
    ...input.images.map((image, i) => {
      const el = document.createElement('button')
      el.textContent = (i === input.images.length - 1 ? 'Current ' : 'Earlier ') + stamp(image.tick)
      pressed(el, i === frame)
      el.onclick = () => choose(i)
      return el
    }),
  )
  element('#goal').textContent = input.personal.goal
  const cues = input.sensations.map(description)
  if (!cues.length) cues.push('No new sounds or sensations.')
  element('#cues').replaceChildren(
    ...cues.map((text) => {
      const entry = document.createElement('div')
      entry.textContent = text
      return entry
    }),
  )
  const { self } = input
  element('#activity').textContent = activity(self)
  element('#left').textContent = self.hands.left
  element('#right').textContent = self.hands.right
}
let noticeTimer = 0
export function notice(text: string) {
  const region = element('#notice')
  region.textContent = text
  region.hidden = false
  clearTimeout(noticeTimer)
  noticeTimer = window.setTimeout(() => (region.hidden = true), 2400)
}
export function details(input: Packet | null, cost: string) {
  element('#title').textContent = input ? 'Private input' : 'Gallery controls'
  element('#guide').hidden = !!input
  element('#budget').textContent = cost
  const data = element('#json')
  data.hidden = !input
  if (input)
    data.textContent = JSON.stringify(
      input,
      (key, value) => (key === 'png' ? '[shown in the private view]' : value),
      2,
    )
  element<HTMLDialogElement>('#info').showModal()
}
