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
import { controllers } from '../content/balance.ts'
import { anatomyStudy } from '../content/anatomy.ts'
import { Bench } from './bench.ts'
import { Lens, type Angle } from './lens.ts'
import { PrivateEyes, type Layer } from './scene.ts'
import { setPracticeModel } from './practice.ts'
import { loadModel } from '../motion/rig.ts'
import { artworkReady } from '../art/paint.ts'
import { element, button, select, setOptions } from '../panel.ts'
import { hz, totalMass, sides, type Side, type Vec } from '../physical/schema.ts'
import type { Input } from '../physical/operator.ts'
import { take } from '../operation/reach.ts'
import { balanceLabel, commands, inspect, fixed, vector } from './inspector.ts'
import {
  catalogue as studies,
  Playback,
  open,
  rates,
  type Vision,
  type Settings,
} from './playback.ts'
import type { UV } from '../perception/projection.ts'
import { pushTool } from './push.ts'
import { example, startExample } from './recordings.ts'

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
const [{ scene }, practiceModel] = await Promise.all([
  loadModel(get('model').textContent!),
  loadModel(get('practice').textContent!),
  artworkReady,
])
setPracticeModel(practiceModel.scene)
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
const anatomy = ['fingers', 'eyes', 'tighten'] as const
const numericSettings = ['mass', 'material', 'pressure', 'scale', 'friction'] as const
select('#rate').replaceChildren(...rates.map((n) => new Option(n + ' Hz', String(n))))
// Links and recordings identify studies by name. Keep the existing
// ordering within each group of earlier experiments.
const sections: Record<string, string> = {
  'Human anatomy': 'Anatomy · direct controls',
  'Pass a loaded tray': 'Earlier studies · Hands, load and release',
  'Push at the desk': 'Pushes, doors and lids',
  'Walk and turn': 'Steps, seating and balance',
  'Rough cylinder': 'Contact surfaces',
  'The apple room': 'Practice rooms',
  'Rolling and sticking': 'Friction and impact',
  'Balance · chest push': 'Joint balance',
  'Free play · full controls': 'Detailed bodies and feedback',
  'Hand · fingertip pinch': 'Digits, grasp and sight',
  'Passage · Moon gate': 'Loaded crossings',
  'Cord · catch on a peg': 'Flexible and breakable objects',
  'Heat · Conductive cylinder': 'Heat and liquid',
  'High shelf · Original reach': 'High reach',
  'Reach · open · 0 cm': 'Moving targets',
  'Operate · The apple room': 'Full control rooms',
  'Shared tray · Level wrists': 'Sharing a load',
  'Perturbation · Forward push · 230 N': 'Individual disturbances',
  'Grip · Block · extended · grouped': 'Hand model comparisons',
}
let section: HTMLOptGroupElement | undefined
for (const [i, { fixture }] of studies.entries()) {
  if (!section || Object.hasOwn(sections, fixture.name)) {
    section = document.createElement('optgroup')
    section.label = sections[fixture.name] ?? 'Studies'
    catalog.append(section)
  }
  section.append(new Option(fixture.name, String(i)))
}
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
let previewEnd = 0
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
let undo: { indices: number[]; actor: number; tick: number }[] = []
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
  else previewEnd = 0
  running = !flag
  elapsed = 0
  last = performance.now()
  document.body.classList.toggle('playing', running)
  get('play').setAttribute('aria-label', running ? 'Pause' : 'Play')
  invalidate()
}
function preview(ticks: number) {
  if (!running || previewEnd) {
    previewEnd = run.w.tick + ticks
    if (!running) pause(false)
  }
}
const bench = new Bench(lens.studio, {
  play: () => run,
  actor: () => actor,
  invalidate,
  choose: (name) => {
    select('#axis').value = name
    axis()
  },
  reset: () => load(studies[catalog.selectedIndex], run.settings),
  preview: (moves, ticks, label) => {
    const indices: number[] = []
    for (const { order, delay } of moves) {
      const index = run.w.commands.length
      if (run.send(actor, order, delay)) indices.push(index)
    }
    if (indices.length) undo.push({ actor, tick: run.w.tick, indices })
    preview(ticks)
    say(
      label +
        (indices.length
          ? ' · ' + indices.length + ' request' + (indices.length === 1 ? '' : 's')
          : ''),
    )
    invalidate()
  },
})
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
  if (w.fixture.people[actor].anatomy) bench.update(body)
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
  button('#tryLift').disabled = !aim
  get('pixel').textContent = aim ? 'Reach to pixel · frame ' + aim.frame : 'Reach to pixel'
  const touch = body?.touch
    .filter((c) => !c.segment.startsWith('Foot') && !c.segment.startsWith('Toe'))
    .sort((a, b) => b.newtons - a.newtons)[0]
  const warmest = body?.touch.reduce((h, t) => Math.max(h, t.skinC ?? -Infinity), -Infinity)
  get('feel').textContent = body
    ? [
        'Body · ' + body.tick,
        touch
          ? touch.segment + '  ' + fixed(touch.kPa, 1) + ' kPa'
          : body.touch.length
            ? 'Sole contact'
            : 'No contact',
        ...(warmest !== undefined && Number.isFinite(warmest)
          ? ['Warmest contact ' + fixed(warmest, 1) + ' °C']
          : []),
        'ω ' + fixed(Math.hypot(...body.angularVelocity), 1) + ' rad/s',
        'a ' + fixed(Math.hypot(...body.specificForce), 1) + ' m/s²',
      ].join('   ·   ')
    : 'Waiting for body feedback'
  get('heard').textContent = sounds
    .slice(-4)
    .map((e) => (e.words ?? e.sound) + ' · ' + e.bearing + ' (' + e.strength + ')')
    .join('   /   ')
  if (element<HTMLDetailsElement>('#bodySignals').open) {
    const lines = body
      ? [
          'Sample ' + body.tick + ' · local XYZ',
          'Up  ' + vector(body.up),
          'Spin  ' + vector(body.angularVelocity) + ' rad/s',
          'Specific force  ' + vector(body.specificForce) + ' m/s²',
          ...[...body.touch]
            .sort(
              (a, b) =>
                (b.skinC ?? 0) - (a.skinC ?? 0) ||
                Number(/^(Foot|Toe)/.test(a.segment)) - Number(/^(Foot|Toe)/.test(b.segment)),
            )
            .map((t) =>
              [
                t.segment + ' · ' + fixed(t.newtons, 1) + ' N · ' + fixed(t.kPa, 1) + ' kPa',
                'At  ' +
                  vector(
                    t.at.map((x) => x * 1000),
                    1,
                  ) +
                  ' mm',
                ...(t.skinC === undefined ? [] : ['Skin  ' + fixed(t.skinC, 1) + ' °C']),
                ...(t.slip && t.shear
                  ? [
                      'Slip  ' +
                        vector(
                          t.slip.map((x) => x * 1000),
                          1,
                        ) +
                        ' mm/s',
                      'Shear  ' + vector(t.shear) + ' N',
                    ]
                  : []),
              ].join('\n'),
            ),
        ]
      : ['Waiting for body feedback']
    get('touchReadings').textContent = lines.join('\n')
  }
  const own = body?.joints.find((j) => j.name === value('axis'))
  if (!own) get('range').textContent = 'Waiting for joint feedback'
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
  const studio = lens.angle === 'Studio' && !privateMode
  get('studioInfo').hidden = !studio || film
  document.body.toggleAttribute('data-studio', studio)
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
        const mode = p.anatomy ? 'Direct joints' : w.drive(i).balance ? balanceLabel(p) : 'Off'
        const label = 'Body ' + (i + 1) + ' · ' + scale + mode
        if (options[i].text !== label) options[i].text = label
      })
    }
    if (panel === 'inspect') inspect(get('inspect'), w, actor, value('axis'))
    if (panel === 'log') commands(get('orders'), w, actor)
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
  const p = run.w.fixture.people[i]
  get('pinch').hidden = !p.fingers
  get('eyeControls').hidden = !!p.anatomy || !p.eyes
  const joints = run.w.rigs[i].axes.map((a) => a.name)
  select('#axis').replaceChildren(...joints.map((j) => new Option(j, j)))
  select('#axis').value = 'elbow_R'
  axis()
  bench.mount(!!p.anatomy)
  resetAim()
  lens.frame(run.w, lens.angle)
  select('#angle').value = lens.angle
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
  person(0)
  say()
  showPanel('operate')
  render()
}
function load(s: Study, settings: Settings = {}, start = 0) {
  const p = new Playback(s, settings, vision)
  if (start) p.seek(start)
  else if (s === anatomyStudy) p.advance(4)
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
  if (document.hidden || !run) return
  try {
    if (running) {
      elapsed += Math.min(0.25, (now - last) / 1000) * hz * Number(value('speed'))
      const end = previewEnd || limit
      const count = Math.min(8, Math.floor(elapsed), end ? end - run.w.tick : Infinity)
      if (count > 0) {
        run.advance(count)
        elapsed -= count
        dirty = true
      }
      if (end && run.w.tick >= end) pause()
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
  undo.push({ indices: [index], actor, tick })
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
click('pinch', () =>
  selected().forEach((side) =>
    send({ kind: 'grip', side, pinch: true, strength: n('strength'), ...manual() }),
  ),
)
get('bodySignals').ontoggle = () => invalidate()
click('release', () => hand(0))
input('strength').oninput = () =>
  (get('strengthVal').textContent = Math.round(n('strength') * 100) + '%')
const reachMode = () => (input('highReach').checked ? { high: true } : {})
click('reach', () => {
  for (const side of selected()) {
    const x = selected().length === 2 ? Math.abs(n('x')) * (side === 'R' ? -1 : 1) : n('x')
    send({ kind: 'reach', side, wrist: [x, n('y'), n('z')], ...reachMode(), ...manual() })
  }
})
click('pixel', () => {
  if (!aim) return
  const offset: Vec = [n('dx'), n('dy'), n('dz')]
  for (const side of selected())
    send({ kind: 'pixel', side, frame: aim.frame, uv: aim.uv, offset, ...reachMode(), ...manual() })
})
click('tryLift', () => {
  if (!aim) return
  const hands = selected()
  if (hands.length !== 1) {
    say('Choose one hand for the lift sequence.')
    return
  }
  const { tick } = run.w,
    delay = n('delay'),
    indices: number[] = []
  for (const { after, input } of take('pixel', aim, hands[0], [0, 0, 0], n('strength'))) {
    const next = run.w.commands.length
    if (!run.send(actor, input, delay + after)) break
    indices.push(next)
  }
  if (indices.length) undo.push({ indices, actor, tick })
  limit = run.duration
  say(
    indices.length === 4
      ? 'Four commands · starts at ' + (tick + delay) + ' · hold ends at ' + (tick + delay + 375)
      : 'Queued ' +
          indices.length +
          ' of 4. Check the delay and choose a fresh pixel on a surface.',
  )
  invalidate()
})
get('view').onclick = (event) => {
  if (run.w.fixture.people[actor].anatomy) return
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
click('glance', () => {
  for (const joint of ['eyePitch', 'eyeYaw'])
    send({ kind: 'joint', joint, mode: 'position', value: radians(joint), ...manual() })
})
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
  const cmd = undo.findLast(
    (u) => u.actor === actor && u.indices.map((i) => run.cancel(i)).some(Boolean),
  )
  if (cmd && run.w.fixture.people[actor].anatomy) preview(35)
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
click('takeOver', () => {
  pause()
  if (!run.takeOver(actor)) return
  limit = 0
  showPanel('operate')
  say('Body ' + (actor + 1) + ' · control from tick ' + run.w.tick + ' · active commands kept')
  render()
})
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
  select('#angle').value = lens.angle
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
function adaptSetup() {
  const direct = input('useAdult').checked
  for (const item of ['balance', ...anatomy]) select('#' + item).disabled = direct
  input('freeStart').disabled = direct
  input('pressure').disabled =
    direct || !run.study.commands.some((c) => c.kind === 'grip' && c.actor === 0)
  const rate = select('#rate')
  for (const option of rate.options) option.disabled = direct && Number(option.value) < 480
  if (direct && Number(rate.value) < 480) rate.value = '720'
}
input('useAdult').onchange = adaptSetup
click('settings', () => {
  pause()
  const f = run.w.fixture,
    c = run.study.commands.find((c) => c.kind === 'grip' && c.actor === 0)
  input('freeStart').checked = !!run.settings.freeStart
  input('pressure').value = String(c?.kind === 'grip' ? c.strength : 0.7)
  const load = f.objects?.[0]
  input('mass').disabled = !load || !!load.fixed
  input('mass').value = String(load ? totalMass(load) : 1)
  input('material').disabled = input('mass').disabled
  input('material').value = String(load?.mu ?? 0.58)
  input('scale').value = String(f.people[0].scale ?? 1)
  input('friction').value = String(f.floorMu ?? 1)
  const original = studies[catalog.selectedIndex]?.fixture.people ?? f.people
  const defaults = (labels: string[]) => (new Set(labels).size > 1 ? 'Mixed' : labels[0])
  select('#balance').options[0].textContent = defaults(original.map(balanceLabel)) + ' · default'
  select('#balance').value = run.settings.balance ?? ''
  for (const key of anatomy) {
    const menu = select('#' + key)
    const names = original.map((p) => menu.options[p[key] ? 1 : 2].text)
    menu.options[0].textContent = defaults(names) + ' · default'
    menu.value = run.settings[key] === undefined ? '' : run.settings[key] ? 'on' : 'off'
  }
  input('senseDelay').placeholder =
    defaults(original.map((p) => String(p.senseDelay ?? 1))) + ' · default'
  input('senseDelay').value = String(run.settings.senseDelay ?? '')
  // Applying a single change must preserve per-piece friction and varying
  // grip strengths, even when the form shows only the first of several.
  for (const key of numericSettings) {
    input(key).defaultValue = input(key).value
  }
  select('#rate').value = String(run.w.spec.substeps * hz)
  input('refine').checked = run.w.spec.refine
  input('noSlip').checked = run.w.spec.noSlip
  input('useAdult').disabled = !!original[0].anatomy
  input('useAdult').checked = !!f.people[0].anatomy
  adaptSetup()
  modal('options').returnValue = 'close'
  modal('options').showModal()
})
modal('options').onclose = () => {
  const action = modal('options').returnValue
  if (action === 'default') load(studies[catalog.selectedIndex])
  if (action === 'apply') {
    const settings = { ...run.settings }
    const adult = input('useAdult').checked
    if (adult) delete settings.grip
    if (adult && !input('useAdult').disabled) settings.adult = true
    else delete settings.adult
    if (!adult && input('freeStart').checked) settings.freeStart = true
    else delete settings.freeStart
    for (const key of anatomy) {
      if (!adult && value(key)) settings[key] = value(key) === 'on'
      else delete settings[key]
    }
    if (input('senseDelay').value) settings.senseDelay = n('senseDelay')
    else delete settings.senseDelay
    const mode = controllers.find((mode) => mode === value('balance'))
    if (mode && !adult) settings.balance = mode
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
const recording = example(studies, query.get('recording'))
const requested = recording?.study ?? studies.find((s) => s.fixture.name === query.get('study'))
if (requested) {
  const rate = Number(query.get('rate')),
    tick = Number(query.get('tick'))
  const direct = !!requested.fixture.people[0].anatomy
  const settings: Settings = rates.includes(rate) && (!direct || rate >= 480) ? { rate } : {}
  const balance = controllers.find((mode) => mode === query.get('balance'))
  if (balance && !direct) settings.balance = balance
  const delay = Number(query.get('delay'))
  if (query.has('delay') && Number.isInteger(delay) && delay >= 0 && delay <= 12)
    settings.senseDelay = delay
  if (recording) {
    const { selected } = recording
    mount(await startExample(requested, selected, vision, tick))
    limit = selected.finish
    get('studyNo').textContent = 'Recorded run'
    get('note').textContent =
      selected.name + ' · ' + selected.rate + ' Hz. Pause and open Commands to take over.'
  } else {
    if (query.get('free') === '1') settings.freeStart = true
    const scale = Number(query.get('scale'))
    if (scale === 0.9 || scale === 1.08) settings.scale = scale
    load(
      requested,
      settings,
      Number.isSafeInteger(tick) && tick >= 0 && tick <= (requested.duration || 180) ? tick : 0,
    )
  }
  const selectedActor = Number(query.get('actor'))
  if (
    Number.isInteger(selectedActor) &&
    selectedActor > 0 &&
    selectedActor < requested.fixture.people.length
  )
    person(selectedActor)
  const layer = query.get('layer')
  if (layer === 'solids' || layer === 'overlay') {
    lens.layer = layer
    select('#layer').value = layer
  }
  const angle = query.get('angle')
  if (angle && Array.from(select('#angle').options).some((o) => o.value === angle)) {
    select('#angle').value = angle
    select('#angle').dispatchEvent(new Event('change'))
  }
  const joint = query.get('axis')
  if (joint && Array.from(select('#axis').options).some((a) => a.value === joint)) {
    select('#axis').value = joint
    axis()
  }
  const panel = query.get('panel')
  showPanel(
    panel === 'log' || panel === 'operate' || panel === 'inspect'
      ? panel
      : recording || direct
        ? 'operate'
        : 'inspect',
  )
  render()
} else load(anatomyStudy)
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
      select('#angle').value = lens.angle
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
