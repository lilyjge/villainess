import { button, element, select } from '../panel.ts'
import { rad } from '../physical/human/segments.ts'
import type { BodySample } from '../physical/senses.ts'
import type { Side } from '../physical/schema.ts'
import type { Motor } from '../physical/world.ts'
import type { Playback } from './playback.ts'
import {
  aim,
  release,
  exercises,
  hold,
  sample,
  handRegions,
  type Region,
  type Detail,
  type Move,
} from './exercises.ts'
import type { Studio } from './studio.ts'

type Callbacks = {
  play: () => Playback
  actor: () => number
  preview: (moves: Move[], ticks: number, label: string) => void
  reset: () => void
  choose: (name: string) => void
  invalidate: () => void
}
const regions: Region[] = [
  'Wrist',
  'Palm',
  'Thumb',
  'Index',
  'Middle',
  'Ring',
  'Little',
  'Arm',
  'Shoulder',
  'Neck',
  'Eyes',
  'Trunk',
  'Hip',
  'Knee',
  'Ankle',
  'Foot',
]
const digits: Record<string, string> = {
  Index: 'Index finger',
  Middle: 'Middle finger',
  Ring: 'Ring finger',
  Little: 'Little finger',
  Arm: 'Arm & elbow',
  Palm: 'Palm arch',
  Foot: 'Foot & toes',
}
const degrees = (x: number) => Math.round(x / rad)
const nameOf = (region: Region) => digits[region] ?? region
const tabs = () => document.querySelectorAll<HTMLButtonElement>('[data-detail]')
const limbs = () => document.querySelectorAll<HTMLButtonElement>('[data-limb]')
type Slider = {
  a: Motor
  input: HTMLInputElement
  measured: HTMLSpanElement
  feedback: HTMLElement
  marker: HTMLElement
}
export class Bench {
  private studio: Studio
  private ui: Callbacks
  private rows: Slider[] = []
  private dragging?: string
  private region = select('#region')
  constructor(studio: Studio, ui: Callbacks) {
    this.studio = studio
    this.ui = ui
    this.region.replaceChildren(...regions.map((r) => new Option(nameOf(r), r)))
    this.region.onchange = () => this.select(this.region.value as Region)
    for (const tab of tabs())
      tab.onclick = () => {
        this.studio.angle = tab.dataset.detail as Detail
        this.labels()
        ui.invalidate()
      }
    for (const tab of limbs())
      tab.onclick = () => {
        this.studio.side = tab.dataset.limb as Side
        this.select(studio.region, studio.angle)
      }
    const test = select('#motionTest')
    test.replaceChildren(...exercises.map((e, i) => new Option(e.label, String(i))))
    button('#tryMotion').onclick = () => {
      const e = exercises[test.selectedIndex]
      this.select(e.region, e.angle ?? 'Front')
      ui.preview(
        sample(ui.play().w, ui.actor(), studio.side, e),
        e.relaxed ? 90 : e.thumbDelay ? 80 : 65,
        e.label,
      )
    }
    button('#neutral').onclick = () =>
      ui.preview(
        this.rows.map(({ a }) => aim(a.name, a.rest)),
        46,
        'Rest ' + studio.region.toLowerCase(),
      )
    button('#relax').onclick = () =>
      ui.preview(
        this.rows.map(({ a }) => release(a.name)),
        60,
        'Released ' + studio.region.toLowerCase(),
      )
    button('#fresh').onclick = ui.reset
    button('#limp').onclick = () => {
      const run = ui.play()
      const active = run.w
        .active(ui.actor())
        .filter((c) => c.kind === 'off' && c.system === 'motors')
      if (active.length) {
        for (const c of active) run.cancel(run.w.commands.indexOf(c))
        ui.preview([], 35, 'Motors enabled')
      } else
        ui.preview(
          [{ delay: 0, order: { kind: 'off', system: 'motors', duration: hold } }],
          120,
          'Motors off',
        )
    }
  }
  mount(enabled: boolean) {
    document.body.toggleAttribute('data-adult', enabled)
    element('#bench').hidden = !enabled
    select('#layer').options[0].text = enabled ? 'Figure' : 'Silk'
    button('#undo').textContent = enabled ? 'Cancel my last movement' : 'Cancel my last command'
    element('#voiceHeading').textContent = enabled ? 'Speak' : 'Look & speak'
    const system = select('#system')
    for (const option of system.options)
      option.disabled = option.hidden = enabled && !['motors', 'posture'].includes(option.value)
    system.value = enabled ? 'posture' : 'balance'
    select('#angle').options[0].disabled = select('#angle').options[0].hidden = !enabled
    element('#eye').setAttribute(
      'alt',
      enabled ? 'Personal view' : 'Private image. Select a pixel to aim a hand.',
    )
    if (enabled) this.select(this.studio.region, this.studio.angle)
  }
  private labels() {
    const { region, angle, side } = this.studio
    for (const tab of tabs()) {
      const view = tab.dataset.detail
      const hand = handRegions.includes(region)
      tab.textContent =
        view === 'Front'
          ? hand
            ? 'Palm'
            : 'Front'
          : view === 'Reverse'
            ? 'Back'
            : hand
              ? 'Edge'
              : 'Side'
      tab.setAttribute('aria-pressed', String(view === angle))
    }
    const shared = ['Trunk', 'Neck', 'Eyes'].includes(region)
    for (const tab of limbs()) {
      tab.disabled = shared
      tab.setAttribute('aria-pressed', String(!shared && tab.dataset.limb === side))
    }
    const name = nameOf(region)
    element('#detailTitle').textContent = shared
      ? name
      : (side === 'L' ? 'Left ' : 'Right ') + name.toLowerCase()
  }
  private select(
    region: Region,
    angle: Detail = region === 'Knee' || region === 'Arm' ? 'Side' : 'Front',
  ) {
    const { studio, ui } = this
    studio.region = region
    studio.angle = angle
    this.region.value = region
    this.labels()
    this.dragging = undefined
    const axes = ui
      .play()
      .w.rigs[ui.actor()].axes.filter(
        (a) =>
          a.region === region && (!/_[LR]$/.test(a.name) || a.name.endsWith('_' + studio.side)),
      )
    this.rows = []
    const root = element('#sliders')
    root.replaceChildren()
    for (const a of axes) {
      const box = document.createElement('div')
      box.className = 'jointSlider'
      box.title = a.name + ' · ' + a.parent + ' → ' + a.child + ' · ' + a.effort.toFixed(2) + ' Nm'
      const label = document.createElement('label')
      label.textContent = a.motion!
      const measured = document.createElement('span')
      label.append(measured)
      const track = document.createElement('div')
      const input = document.createElement('input')
      input.type = 'range'
      input.id = 'pose-' + a.name
      label.htmlFor = input.id
      input.min = String(degrees(a.range[0]))
      input.max = String(degrees(a.range[1]))
      input.step = '1'
      input.setAttribute('aria-label', a.motion!)
      input.value = String(degrees(a.rest))
      const marker = document.createElement('i')
      track.append(input, marker)
      const info = document.createElement('div')
      const limits = document.createElement('span')
      limits.textContent = input.min + '° to ' + input.max + '°'
      const feedback = document.createElement('span')
      info.append(limits, feedback)
      box.append(label, track, info)
      root.append(box)
      input.oninput = () => {
        this.dragging = a.name
        measured.textContent = 'Aim ' + input.value + '°'
      }
      input.onchange = () => {
        this.dragging = undefined
        ui.choose(a.name)
        ui.preview([aim(a.name, input.valueAsNumber * rad)], 44, a.motion!)
      }
      input.onblur = input.onpointercancel = () => {
        this.dragging = undefined
        ui.invalidate()
      }
      this.rows.push({ a, input, measured, marker, feedback })
    }
    if (axes.length) ui.choose(axes[0].name)
    ui.invalidate()
  }
  update(body: BodySample | undefined) {
    const { ui } = this,
      run = ui.play()
    const active = run.w.active(ui.actor())
    const limp = active.some((c) => c.kind === 'off' && c.system === 'motors')
    button('#tryMotion').disabled = button('#neutral').disabled = button('#relax').disabled = limp
    const postureOff = active.some((c) => c.kind === 'off' && c.system === 'posture')
    button('#limp').textContent = limp ? 'Re-engage motors' : 'Motors off'
    for (const { a, input, measured, marker, feedback } of this.rows) {
      input.disabled = limp
      const motion = body?.joints.find((j) => j.name === a.name)
      const raw = active.findLast((c) => c.kind === 'joint' && c.joint === a.name)
      const live = motion?.angle
      const passive =
        limp ||
        (raw?.kind === 'joint'
          ? (raw.mode === 'effort' && raw.value === 0) || raw.cap === 0
          : postureOff)
      let target = a.rest
      if (passive) target = live ?? target
      else if (raw?.kind === 'joint')
        target = raw.mode === 'position' ? raw.value : (live ?? target)
      if (this.dragging !== a.name) {
        input.value = String(degrees(target))
        measured.textContent = live !== undefined ? (live / rad).toFixed(1) + '°' : '—'
      }
      input.setAttribute('aria-valuetext', input.value + ' degrees')
      marker.hidden = live === undefined
      if (live !== undefined) {
        const t = (live - a.range[0]) / (a.range[1] - a.range[0])
        marker.style.left = Math.max(0, Math.min(1, t)) * 100 + '%'
      }
      feedback.textContent = motion
        ? (passive ? 'Free' : motion.effort.toFixed(2) + ' Nm') +
          ' · ' +
          (motion.speed / rad).toFixed(0) +
          '°/s'
        : 'Awaiting sample'
    }
  }
}
