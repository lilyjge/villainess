import {
  createIcons,
  Eye,
  Download,
  FolderOpen,
  CircleHelp,
  SlidersHorizontal,
  Play,
  Pause,
  StepForward,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  MoveUpRight,
} from 'lucide'
import type { Study } from '../content/physical.ts'
import { labStudies as studies, modes } from '../content/balance.ts'
import { Lens, type Angle } from './lens.ts'
import { PrivateEyes, type Layer } from './scene.ts'
import { loadModel } from '../motion/rig.ts'
import { artworkReady } from '../art/paint.ts'
import { element, button, select, setOptions } from '../panel.ts'
import { hz, totalMass, sides, type Side, type Vec } from '../physical/schema.ts'
import type { Input } from '../physical/operator.ts'
import { balanceLabel, commands, inspect, fixed, vector } from './inspector.ts'
import { Playback, open, rates, type Vision, type Settings } from './playback.ts'
import type { UV } from '../perception/projection.ts'
import { pushTool } from './push.ts'

createIcons({
  icons: {
    Eye,
    Download,
    FolderOpen,
    CircleHelp,
    SlidersHorizontal,
    Play,
    Pause,
    StepForward,
    RotateCcw,
    ChevronLeft,
    ChevronRight,
    MoveUpRight,
  },
})
const get = (name: string) => element('#' + name)
const input = (name: string) => element<HTMLInputElement>('#' + name)
const n = (name: string) => input(name).valueAsNumber
const value = (name: string) => select('#' + name).value
const click = (name: string, action: () => void) => (button('#' + name).onclick = action)
const say = (text = '') => (get('receipt').textContent = text)
const [{ scene }] = await Promise.all([loadModel(get('model').textContent!), artworkReady])
const lens = new Lens(element('#stage'), scene)
const eyes = new PrivateEyes(scene)
const vision: Vision = {
  arrange: (w) => eyes.arrange(w),
  capture: eyes.capture,
  depth: eyes.eyes.projections,
  clear: () => eyes.eyes.projections.clear(),
}
const canvas = get('screen'),
  picture = element<HTMLImageElement>('#eye')
const catalog = select('#study')
const numericSettings = ['mass', 'material', 'pressure', 'scale', 'friction'] as const
select('#rate').replaceChildren(...rates.map((n) => new Option(n + ' Hz', String(n))))
setOptions(
  catalog,
  studies.map((s) => s.fixture.name),
)
let run: Playback
let running = false,
  privateMode = false,
  dirty = true,
  film = false
let panel = 'operate',
  elapsed = 0,
  last = 0,
  limit = 0
let frame: number | undefined, aim: { uv: UV; frame: number } | undefined
let actor = 0
let pendingFrame: number | undefined
// The interactive viewer has no background clock. Coalesce UI updates and
// stop requesting frames entirely when the paused view is up to date.
function schedule() {
  if (pendingFrame === undefined && !document.hidden) pendingFrame = requestAnimationFrame(animate)
}
function invalidate() {
  dirty = true
  schedule()
}
let undo: { index: number; actor: number; tick: number }[] = []
const probe = pushTool(
  lens,
  () => run.w,
  pause,
  (push) => {
    if (!run.push(push)) return false
    limit = run.duration
    showPanel('log')
    render()
    return true
  },
)
const size = () => {
  if (privateMode) return
  const ratio = Math.min(devicePixelRatio, 1.6)
  lens.resize(Math.round(canvas.clientWidth * ratio), Math.round(canvas.clientHeight * ratio))
  invalidate()
}
function pause(flag = true) {
  if (!flag) probe.close()
  running = !flag
  elapsed = 0
  last = performance.now()
  document.body.classList.toggle('playing', running)
  get('play').setAttribute('aria-label', running ? 'Pause' : 'Play')
  invalidate()
}
function point(uv?: UV) {
  const box = get('view'),
    aimEl = get('aim')
  aimEl.hidden = !uv
  if (!uv) return
  const width = Math.min(box.clientWidth, box.clientHeight * 1.6)
  aimEl.style.left = box.clientWidth / 2 + width * (uv[0] - 0.5) + 'px'
  aimEl.style.top = box.clientHeight / 2 + (width / 1.6) * (uv[1] - 0.5) + 'px'
}
function resetAim() {
  aim = undefined
  frame = undefined
  point()
}
function notes() {
  const { w, senses } = run
  const packet = senses.read(actor)
  const { body, image, sounds } = packet
  if (frame !== image?.frame || !image) {
    frame = image?.frame
    if (image) picture.src = image.png
    else picture.removeAttribute('src')
  }
  get('wait').hidden = !!image
  get('exposure').textContent = image ? 'Eye · ' + image.tick : 'No frame'
  if (aim && w.tick - aim.frame > 3 * hz) {
    aim = undefined
    say('That exposure expired. Pick a new point.')
  }
  point(aim?.frame === image?.frame ? aim?.uv : undefined)
  button('#pixel').disabled = !aim
  get('pixel').textContent = aim ? 'Reach to pixel · frame ' + aim.frame : 'Reach to pixel'
  const touch = body?.touch
    .filter((c) => !c.segment.startsWith('Foot') && !c.segment.startsWith('Toe'))
    .sort((a, b) => b.newtons - a.newtons)[0]
  get('feel').textContent = body
    ? [
        'Body · ' + body.tick,
        touch
          ? touch.segment + '  ' + fixed(touch.kPa, 1) + ' kPa'
          : body.touch.length
            ? 'Sole contact'
            : 'No contact',
        'ω ' + fixed(Math.hypot(...body.angularVelocity), 1) + ' rad/s',
        'a ' + fixed(Math.hypot(...body.specificForce), 1) + ' m/s²',
      ].join('   ·   ')
    : 'Waiting for body feedback'
  get('heard').textContent = sounds
    .slice(-4)
    .map((e) => (e.words ?? e.sound) + ' · ' + e.bearing + ' (' + e.strength + ')')
    .join('   /   ')
  const own = body?.joints.find((j) => j.name === value('axis'))
  if (own) {
    const info = w.rigs[actor].axes.find((j) => j.name === own.name)!
    get('range').textContent =
      'Range ' +
      vector(info.range) +
      ' rad · ' +
      fixed(own.angle) +
      ' rad · ' +
      fixed(own.speed) +
      ' rad/s · ' +
      fixed(own.effort) +
      ' Nm'
  }
}
let updated = -1
function render(force = true) {
  if (!privateMode) lens.draw(run.w)
  dirty = false
  if (film) return
  const { w } = run
  const tick = w.tick
  notes()
  input('time').max = String(Math.max(tick, limit || 900))
  input('time').value = String(tick)
  get('now').textContent = fixed(tick / hz) + ' s'
  get('tick').textContent = 'Tick ' + tick
  get('status').textContent = (running ? 'Live' : 'Paused') + ' · ' + hz * w.substeps + ' Hz'
  if (force || !running || tick - updated >= 6) {
    if (!privateMode) {
      const options = select('#actor').options
      w.fixture.people.forEach((p, i) => {
        const scale = p.scale && p.scale !== 1 ? Math.round(p.scale * 100) + '% · ' : ''
        const mode = w.drive(i).balance ? balanceLabel(p) : 'Off'
        const label = 'Body ' + (i + 1) + ' · ' + scale + mode
        if (options[i].text !== label) options[i].text = label
      })
    }
    if (panel === 'inspect') inspect(get('inspect'), w, actor, value('axis'))
    if (panel === 'log') commands(get('log'), w, actor)
    updated = tick
  }
}
function showPanel(name: string) {
  panel = name
  for (const b of document.querySelectorAll<HTMLElement>('[data-panel]')) {
    b.classList.toggle('selected', b.dataset.panel === name)
    get(b.dataset.panel!).hidden = b.dataset.panel !== name
  }
  get('scroll').scrollTop = 0
  invalidate()
}
function axis() {
  const a = run.w.rigs[actor].axes.find((j) => j.name === value('axis'))!
  input('cap').value = String(+a.effort.toFixed(4))
  get('unit').textContent = (
    { position: 'Angle · rad', velocity: 'Speed · rad/s', effort: 'Effort · Nm' } as Record<
      string,
      string
    >
  )[value('mode')]
  invalidate()
}
function person(i: number) {
  probe.close()
  actor = i
  select('#actor').value = String(i)
  lens.actor = i
  const joints = run.w.rigs[i].axes.map((a) => a.name)
  select('#axis').replaceChildren(...joints.map((j) => new Option(j, j)))
  select('#axis').value = 'elbow_R'
  axis()
  resetAim()
  lens.frame(run.w, lens.angle)
}
function mount(next: Playback) {
  pause()
  run?.free()
  run = next
  undo = []
  const { study, w } = run
  catalog.value = String(studies.findIndex((s) => s.fixture.name === study.fixture.name))
  limit = run.duration
  get('studyNo').textContent =
    'Study ' + String(catalog.selectedIndex + 1).padStart(2, '0') + ' / ' + studies.length
  get('title').textContent = study.fixture.name
  const balance = w.fixture.people.map(balanceLabel)
  get('note').textContent =
    study.note + (new Set(balance).size > 1 ? ' From left, ' + balance.join(' · ') + '.' : '')
  setOptions(select('#actor'), balance)
  lens.arrange(w, study.camera)
  select('#angle').value = 'Scene'
  person(0)
  say()
  showPanel('operate')
  render()
}
function load(s: Study, settings: Settings = {}, start = 0) {
  const p = new Playback(s, settings, vision)
  if (start) p.seek(start)
  mount(p)
}
function seek(tick: number) {
  probe.close()
  pause()
  run.seek(Math.max(0, tick))
  undo = undo.filter((x) => x.tick <= run.w.tick)
  resetAim()
  say()
  render()
}
function animate(now: number) {
  pendingFrame = undefined
  if (document.hidden) return
  try {
    if (running) {
      elapsed += Math.min(0.25, (now - last) / 1000) * hz * Number(value('speed'))
      const count = Math.min(8, Math.floor(elapsed), limit ? limit - run.w.tick : Infinity)
      if (count > 0) {
        run.advance(count)
        elapsed -= count
        dirty = true
      }
      if (limit && run.w.tick >= limit) pause()
    }
    last = now
    if (dirty) render(false)
  } catch (error) {
    pause()
    dirty = false
    say(String(error))
  }
  if (running) schedule()
}
function toggle() {
  if (!running && limit && run.w.tick >= limit) seek(0)
  pause(running)
}
function send(order: Input) {
  const tick = run.w.tick,
    index = run.w.commands.length
  if (!run.send(actor, order, n('delay'))) {
    say('Request unavailable. Check the timing and the selected input.')
    return
  }
  undo.push({ index, actor, tick })
  limit = run.duration
  say(
    'Body ' +
      (actor + 1) +
      ' · ' +
      order.kind +
      ' at tick ' +
      (tick + n('delay')) +
      (running ? '' : ' · Press play to run'),
  )
  invalidate()
}
function manual() {
  const duration = n('duration')
  return { duration, fade: Math.min(n('fade'), duration) }
}
const selected = () => (value('side') === 'both' ? sides : [value('side') as Side])
const hand = (strength: number) =>
  selected().forEach((side) => send({ kind: 'grip', side, strength, ...manual() }))
click('grip', () => hand(n('strength')))
click('release', () => hand(0))
input('strength').oninput = () =>
  (get('strengthVal').textContent = Math.round(n('strength') * 100) + '%')
click('reach', () => {
  for (const side of selected()) {
    const x = selected().length === 2 ? Math.abs(n('x')) * (side === 'R' ? -1 : 1) : n('x')
    send({ kind: 'reach', side, wrist: [x, n('y'), n('z')], ...manual() })
  }
})
click('pixel', () => {
  if (!aim) return
  const offset: Vec = [n('dx'), n('dy'), n('dz')]
  for (const side of selected())
    send({ kind: 'pixel', side, frame: aim.frame, uv: aim.uv, offset, ...manual() })
})
get('view').onclick = (event) => {
  if (frame === undefined) return
  const rect = picture.getBoundingClientRect(),
    width = Math.min(rect.width, rect.height * 1.6)
  const uv: UV = [
    0.5 + (event.clientX - rect.x - rect.width / 2) / width,
    0.5 + ((event.clientY - rect.y - rect.height / 2) * 1.6) / width,
  ]
  if (uv.every((k) => k >= 0 && k <= 1)) {
    aim = { uv, frame }
    invalidate()
    say('Selected frame ' + frame + ' · ' + vector(uv))
  }
}
const radians = (id: string) => (n(id) * Math.PI) / 180
click('walk', () =>
  send({
    kind: 'step',
    left: n('left'),
    forward: n('forward'),
    turn: radians('turn'),
    duration: n('duration'),
  }),
)
click('sit', () => send({ kind: 'sit', amount: 1, ...manual() }))
click('rise', () => send({ kind: 'sit', amount: 0, ...manual() }))
click('look', () =>
  send({ kind: 'gaze', pitch: radians('pitch'), yaw: radians('yaw'), ...manual() }),
)
click('speak', () =>
  send({
    kind: 'speak',
    words: input('words').value,
    level: +value('level'),
    duration: n('duration'),
  }),
)
select('#mode').onchange = select('#axis').onchange = axis
click('drive', () =>
  send({
    kind: 'joint',
    joint: value('axis'),
    mode: value('mode') as 'position' | 'velocity' | 'effort',
    cap: n('cap'),
    value: n('value'),
    ...manual(),
  }),
)
click('off', () =>
  send({
    kind: 'off',
    system: value('system') as Extract<Input, { kind: 'off' }>['system'],
    duration: n('duration'),
  }),
)
click('undo', () => {
  const cmd = undo.findLast((u) => u.actor === actor && run.cancel(u.index))
  say(cmd ? 'Cancelled at tick ' + run.w.tick : 'No live manual request')
  invalidate()
})
for (const item of document.querySelectorAll<HTMLElement>('[data-panel]'))
  item.onclick = () => showPanel(item.dataset.panel!)
get('inspect').onclick = (e) => {
  const name = (e.target as HTMLElement).dataset.axis
  if (!name) return
  select('#axis').value = name
  axis()
  showPanel('operate')
  get('axis').closest('details')!.open = true
  get('axis').scrollIntoView({ block: 'center' })
}
get('log').onclick = (e) => {
  const load = (e.target as HTMLElement).dataset.cancelPush
  if (load !== undefined && run.cancelPush(Number(load))) {
    probe.close()
    render()
    return
  }
  const id = (e.target as HTMLElement).dataset.cancel
  if (id !== undefined && run.cancel(Number(id))) {
    say('Cancelled at tick ' + run.w.tick)
    render()
  }
}
select('#angle').onchange = () => {
  probe.close()
  lens.frame(run.w, value('angle') as Angle)
  invalidate()
}
select('#layer').onchange = () => {
  lens.layer = value('layer') as Layer
  invalidate()
}
select('#actor').onchange = () => person(+value('actor'))
catalog.onchange = () => load(studies[catalog.selectedIndex])
const change = (delta: number) =>
  load(studies[(catalog.selectedIndex + delta + studies.length) % studies.length])
click('prev', () => change(-1))
click('next', () => change(1))
click('restart', () => seek(0))
click('play', toggle)
click('step', () => {
  probe.close()
  pause()
  run.advance()
  render()
})
input('time').oninput = () => seek(n('time'))
click('private', () => {
  probe.close()
  privateMode = !privateMode
  document.body.toggleAttribute('data-private', privateMode)
  element('#private span').textContent = privateMode ? 'Show spectator' : 'Eyes only'
  if (privateMode) canvas.append(get('view'))
  else element('.actor').after(get('view'))
  showPanel('operate')
  say()
  size()
})
function modal(id: string) {
  return element<HTMLDialogElement>('#' + id)
}
click('help', () => {
  pause()
  modal('guide').showModal()
})
click('settings', () => {
  pause()
  const f = run.w.fixture,
    c = run.study.commands.find((c) => c.kind === 'grip' && c.actor === 0)
  input('pressure').disabled = c?.kind !== 'grip'
  input('pressure').value = String(c?.kind === 'grip' ? c.strength : 0.7)
  const load = f.objects?.[0]
  input('mass').disabled = !load || !!load.fixed
  input('mass').value = String(load ? totalMass(load) : 1)
  input('material').disabled = input('mass').disabled
  input('material').value = String(load?.mu ?? 0.58)
  input('scale').value = String(f.people[0].scale ?? 1)
  input('friction').value = String(f.floorMu ?? 1)
  select('#balance').value = run.settings.balance ?? ''
  // Applying a single change must preserve per-piece friction and varying
  // grip strengths, even when the form shows only the first of several.
  for (const key of numericSettings) {
    input(key).defaultValue = input(key).value
  }
  select('#rate').value = String(run.w.spec.substeps * hz)
  input('refine').checked = run.w.spec.refine
  input('noSlip').checked = run.w.spec.noSlip
  modal('options').returnValue = 'close'
  modal('options').showModal()
})
modal('options').onclose = () => {
  const action = modal('options').returnValue
  if (action === 'default') load(studies[catalog.selectedIndex])
  if (action === 'apply') {
    const settings = { ...run.settings }
    const mode = modes.find((mode) => mode === value('balance'))
    if (mode) settings.balance = mode
    else delete settings.balance
    if (+value('rate') !== run.w.spec.substeps * hz) settings.rate = +value('rate')
    for (const key of ['refine', 'noSlip'] as const)
      if (input(key).checked !== run.w.spec[key]) settings[key] = input(key).checked
    for (const key of numericSettings) {
      if (!input(key).disabled && n(key) !== Number(input(key).defaultValue))
        settings[key === 'pressure' ? 'grip' : key] = n(key)
    }
    try {
      load(studies[catalog.selectedIndex], settings)
    } catch (error) {
      say(String(error))
    }
  }
}
click('save', () => {
  pause()
  const url = URL.createObjectURL(
    new Blob([JSON.stringify(run.archive())], { type: 'application/json' }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = 'Palace-' + run.study.fixture.name + '-' + run.w.tick + '.json'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 15000)
})
click('load', () => {
  pause()
  input('file').click()
})
input('file').onchange = async () => {
  const file = input('file').files?.[0]
  if (!file) return
  input('file').value = ''
  try {
    const record = JSON.parse(await file.text())
    mount(open(record, vision))
    say('Replayed and verified tick ' + run.w.tick)
  } catch (error) {
    say('Unable to open recording. ' + String(error))
  }
}
window.addEventListener('keydown', (e) => {
  if (
    (e.target as HTMLElement).matches('input,select,button,summary') ||
    document.querySelector('dialog[open]') ||
    e.altKey ||
    e.ctrlKey ||
    e.metaKey
  )
    return
  if (e.code === 'Space') {
    e.preventDefault()
    toggle()
  }
  if (e.code === 'ArrowRight') {
    e.preventDefault()
    button('#step').click()
  }
  if (e.code === 'ArrowLeft') {
    e.preventDefault()
    seek(run.w.tick - 1)
  }
})
lens.controls.addEventListener('change', invalidate)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (running) pause()
    if (pendingFrame !== undefined) cancelAnimationFrame(pendingFrame)
    pendingFrame = undefined
  } else if (dirty) schedule()
})
new ResizeObserver(size).observe(canvas)
size()
// The local reports can select a built-in study, controller, actor and
// bounded instant. Never load external data from a URL.
const query = new URLSearchParams(location.hash.slice(1))
const requested = studies.find((s) => s.fixture.name === query.get('study'))
if (requested) {
  const rate = Number(query.get('rate')),
    tick = Number(query.get('tick'))
  const settings: Settings = rates.includes(rate) ? { rate } : {}
  const balance = modes.find((mode) => mode === query.get('balance'))
  if (balance) settings.balance = balance
  load(
    requested,
    settings,
    Number.isSafeInteger(tick) && tick >= 0 && tick <= (requested.duration || 180) ? tick : 0,
  )
  const selectedActor = Number(query.get('actor'))
  if (
    Number.isInteger(selectedActor) &&
    selectedActor > 0 &&
    selectedActor < requested.fixture.people.length
  )
    person(selectedActor)
  if (query.get('layer') === 'solids') {
    lens.layer = 'solids'
    select('#layer').value = 'solids'
  }
  showPanel('inspect')
  render()
} else load(studies[0], {}, 6)
document.body.dataset.ready = 'true'

// The offline test and film harnesses are privileged spectator tools.
// A private controller receives only the operator closures.
Object.assign(window, {
  palace: {
    get run() {
      return run
    },
    lens,
    eyes,
    vision,
    load,
    seek,
    render,
    study: (name: string) => structuredClone(studies.find((s) => s.fixture.name === name)),
    frame(name: Angle, layer: Layer = 'silk') {
      lens.frame(run.w, name)
      lens.layer = layer
      select('#angle').value = name
      select('#layer').value = layer
      render()
    },
    film(on: boolean) {
      film = on
      document.body.toggleAttribute('data-film', on)
      size()
      render()
    },
  },
})
