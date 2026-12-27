import './style.css'
import {
  createIcons,
  Flower2,
  ChevronDown,
  Download,
  FolderOpen,
  CircleHelp,
  Landmark,
  PersonStanding,
  ScanFace,
  Rotate3d,
  Maximize2,
  Minimize2,
  Mouse,
  Eye,
  Braces,
  ScanEye,
  CircleStop,
  RotateCcw,
  Play,
  Pause,
  ChevronLeft,
  ChevronRight,
  X,
} from 'lucide'
import { artworkReady } from './art/paint.ts'
import { loadModel } from './motion/rig.ts'
import { trials, type Trial } from './content/recordings.ts'
import { hz, type Hand, type State } from './world/types.ts'
import { Eyes } from './perception/eyes.ts'
import { controls, type Request } from './perception/actions.ts'
import type { Archive, Run, Witness } from './perception/run.ts'
import { begin, decisions, inspect, loadArchive } from './review.ts'
import { Viewer } from './viewer.ts'
import type { Shot } from './view.ts'
import {
  element,
  button,
  select,
  pressed,
  setOptions,
  stamp,
  paintPacket,
  notice,
  details,
} from './panel.ts'

createIcons({
  icons: {
    Flower2,
    ChevronDown,
    Download,
    FolderOpen,
    CircleHelp,
    Landmark,
    PersonStanding,
    ScanFace,
    Rotate3d,
    Maximize2,
    Minimize2,
    Mouse,
    Eye,
    Braces,
    ScanEye,
    CircleStop,
    RotateCcw,
    Play,
    Pause,
    ChevronLeft,
    ChevronRight,
    X,
  },
  nameAttr: 'data-icon',
})
const rooms = select('#trial'),
  people = select('#person'),
  slider = element<HTMLInputElement>('#history')
const views = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-view]'))
const log = element('#clock'),
  file = element<HTMLInputElement>('#file')
const aim = button('#aim'),
  action = select('#action'),
  hand = select('#hand')
const overlay = element('#load')

async function init() {
  const entry = document.body.dataset.entry
  const simulation = entry ? entry === 'simulation' : new URLSearchParams(location.search).has('simulation')
  const [{ scene, triangles }] = await Promise.all([
    loadModel(simulation ? '/models/consort-day.glb' : '/models/consort.glb'),
    artworkReady,
  ])
  const viewer = new Viewer(element<HTMLCanvasElement>('#court'), scene)
  const eyes = new Eyes(scene)
  const lens = viewer.lens
  let run: Run | null = null,
    tape: Archive | null = null,
    trial: Trial = trials[0]
  let seat = 0,
    paused = true,
    accumulator = 0,
    stop: number | undefined
  let past: ReturnType<typeof inspect> | null = null
  let history: Witness[] = [],
    witness: Witness,
    frame = 0
  let fps = 0,
    frames = 0,
    since = 0,
    last = performance.now()
  const moments = () => tape?.moments ?? run!.moments
  const state = (): State => past?.state ?? run!.world.state
  const archive = () => (tape ? structuredClone(tape) : run!.archive())
  const actor = (index: number) => {
    if (!run) throw new Error('Recordings are read only')
    return controls(run, eyes.projections, run.world.state.people[index].id)
  }
  function stats() {
    return {
      ...viewer.stats(),
      fps,
      casts: state().people.length,
      trianglesPerModel: triangles,
      counts: run ? { ...run.counts } : null,
      tick: state().tick,
      paused,
      reviewing: !!past,
    }
  }
  function pause(on = true) {
    paused = on || !!tape
    accumulator = 0
    last = performance.now()
    element('#go').hidden = !paused
    element('#hold').hidden = paused
    viewer.refresh()
  }
  function reflect() {
    const current = history.indexOf(witness)
    slider.max = String(history.length - 1)
    slider.value = String(current)
    slider.disabled = history.length === 1
    button('#previous').disabled = current === 0
    button('#next').disabled = current === history.length - 1
    element('#counter').textContent = 'Decision ' + (current + 1) + ' / ' + history.length
    button('#live').disabled =
      !past ||
      (!!tape && current === history.length - 1 && frame === witness.selected.images.length - 1)
    button('#play').disabled = !!tape
    button('#step').disabled = !!tape || !!past
    element('#actions').hidden = !!past
    aim.disabled = !!past
    log.textContent = stamp(state().tick)
    paintPacket(past?.packet ?? run!.input(state().people[seat].id)!, frame, (i) =>
      seek(current, i),
    )
  }
  function live() {
    if (tape) return seek(history.length - 1)
    past = null
    history = decisions(moments(), seat)
    witness = history.at(-1)!
    frame = witness.selected.images.length - 1
    reflect()
    viewer.refresh()
    return true
  }
  function seek(index: number, image?: number) {
    const target = history[index]
    if (!target || (image !== undefined && !target.selected.images[image])) return false
    pause()
    witness = target
    frame = image ?? target.selected.images.length - 1
    past = inspect(moments(), witness, frame)
    reflect()
    viewer.draw(state(), seat, 0, true)
    return true
  }
  function choose(index: number) {
    if (!state().people[index]) return false
    const tick = state().tick
    seat = index
    people.value = String(seat)
    if (past) {
      history = decisions(moments(), seat)
      seek(
        Math.max(
          0,
          history.findLastIndex((w) => w.selected.tick <= tick),
        ),
      )
    } else live()
    if (lens.shot !== 'gallery') frameView(lens.shot)
    return true
  }
  function frameView(mode: Shot) {
    viewer.frame(mode, state(), seat)
    for (const b of views) pressed(b, b.dataset.view === mode)
    pressed(button('#spin'), false)
  }
  function reset(s: State, wide?: Trial['view']) {
    pause()
    past = null
    seat = 0
    setOptions(
      people,
      s.people.map((_, i) => 'Actor ' + (i + 1)),
    )
    for (const option of Array.from(action.options))
      if (['hand', 'foot'].includes(option.value)) option.hidden = !s.dynamics
    if (action.selectedOptions[0].hidden) action.value = 'reach'
    updateAction()
    viewer.arrange(s, wide)
    history = decisions(moments(), seat)
    if (tape) seek(0)
    else live()
    frameView('gallery')
    viewer.draw(state(), seat, 0, true)
    last = performance.now()
  }
  function load(data: Trial) {
    run = begin(data, eyes.read, (s) => eyes.arrange(s))
    tape = null
    trial = data
    stop = data.stop
    setOptions(
      rooms,
      trials.map((t) => t.title),
    )
    const i = trials.indexOf(data)
    if (i < 0) rooms.add(new Option(data.title, '-1'))
    rooms.value = String(i)
    reset(run.world.state, data.view)
  }
  function openRecording(json: string) {
    const recording = loadArchive(json)
    run = null
    tape = recording
    eyes.projections.clear()
    setOptions(
      rooms,
      trials.map((t) => t.title),
    )
    rooms.add(new Option('Saved recording', '-1'))
    rooms.value = '-1'
    reset(tape.moments[0].state)
  }
  function play() {
    if (!run) return
    if (past) live()
    pause(false)
  }
  function simulate(ticks: number) {
    if (!run || past || !ticks) return
    run.advance(ticks)
    if (run.channel(state().people[seat].id).latest !== witness) live()
    log.textContent = stamp(state().tick)
    if (stop !== undefined && state().tick >= stop) {
      stop = undefined
      pause()
    }
  }
  function advance(seconds: number) {
    if (!paused || past || !Number.isFinite(seconds) || seconds < 0 || seconds > 60) return false
    simulate(Math.round(seconds * hz))
    viewer.draw(state(), seat, 0, true)
    return true
  }
  function restart() {
    if (tape) seek(0)
    else load(trial)
  }
  function spin(on: boolean) {
    lens.spin = on
    pressed(button('#spin'), on)
    viewer.refresh()
  }
  function hide(on: boolean) {
    element('#app').classList.toggle('clean', on)
    button('#restore').hidden = !on
    viewer.resize()
  }
  function updateAction() {
    const limb = action.value === 'foot' ? 'foot' : 'hand'
    hand.setAttribute('aria-label', limb === 'foot' ? 'Foot' : 'Hand')
    hand.options[0].text = 'Right ' + limb
    hand.options[1].text = 'Left ' + limb
    hand.disabled = ['walk', 'look'].includes(action.value)
  }
  aim.onclick = (e) => {
    if (!run || past) return
    const box = aim.getBoundingClientRect()
    const uv: [number, number] =
      e.detail === 0
        ? [0.5, 0.5]
        : [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height]
    const target = { frame: witness.selected.images[frame].frame, uv }
    const side = hand.value as Hand
    const limb = action.value
    const request: Request =
      limb === 'hand' || limb === 'foot'
        ? { action: 'strike', limb, side, power: 0.5, ...target }
        : ({ action: action.value, hand: side, ...target } as Request)
    if (!actor(seat).attempt(request)) return notice('This view has expired. Inspect again to aim.')
    const marker = element('#reticle')
    marker.style.left = 100 * uv[0] + '%'
    marker.style.top = 100 * uv[1] + '%'
    marker.hidden = false
    stop = undefined
    play()
    notice('Queued · ' + action.selectedOptions[0].text)
  }
  action.onchange = updateAction
  function inspectNow() {
    actor(seat).inspect()
    if (paused)
      advance(run!.channel(state().people[seat].id).sensors.untilNextView(state().tick) / hz)
  }
  button('#inspect').onclick = inspectNow
  button('#cancel').onclick = () => {
    actor(seat).cancel()
    inspectNow()
    notice('Queue canceled. Completed effects remain.')
  }
  button('#packet').onclick = () => details(past?.packet ?? run!.input(state().people[seat].id), '')
  button('#help').onclick = () => {
    const c = run?.counts
    details(
      null,
      c
        ? c.draws +
            ' eye views · ' +
            c.decisions +
            ' decisions · ' +
            c.images +
            ' selected images · ' +
            c.calls +
            ' model calls · ' +
            c.retries +
            ' retries'
        : 'Saved recording · read only',
    )
  }
  slider.oninput = () => seek(Number(slider.value))
  button('#previous').onclick = () => seek(history.indexOf(witness) - 1)
  button('#next').onclick = () => seek(history.indexOf(witness) + 1)
  button('#live').onclick = live
  rooms.onchange = () => {
    if (Number(rooms.value) >= 0) load(trials[Number(rooms.value)])
  }
  people.onchange = () => choose(Number(people.value))
  button('#restart').onclick = restart
  button('#play').onclick = () => (paused ? play() : pause())
  button('#step').onclick = () => {
    pause()
    advance(1)
  }
  button('#spin').onclick = () => spin(!lens.spin)
  button('#hide').onclick = () => hide(true)
  button('#restore').onclick = () => hide(false)
  lens.onManual = () => spin(false)
  for (const b of views) b.onclick = () => frameView(b.dataset.view as Shot)
  button('#save').onclick = () => {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(archive())], { type: 'application/json' }),
    )
    link.download = 'palace-' + state().tick + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  button('#open').onclick = () => file.click()
  file.onchange = async () => {
    const f = file.files?.[0]
    if (!f) return
    try {
      openRecording(await f.text())
    } catch {
      notice('This file is not a complete palace recording.')
    }
    file.value = ''
  }
  window.addEventListener('keydown', (e) => {
    if (
      e.repeat ||
      e.ctrlKey ||
      e.metaKey ||
      e.altKey ||
      element<HTMLDialogElement>('#info').open ||
      e.target instanceof HTMLSelectElement ||
      e.target instanceof HTMLInputElement
    )
      return
    switch (e.code) {
      case 'Space':
        e.preventDefault()
        paused ? play() : pause()
        break
      case 'Digit1':
        frameView('portrait')
        break
      case 'Digit2':
        frameView('figure')
        break
      case 'Digit3':
        frameView('gallery')
        break
      case 'KeyO':
        spin(!lens.spin)
        break
      case 'KeyH':
        hide(button('#restore').hidden)
        break
      case 'Escape':
        hide(false)
        break
      case 'KeyR':
        restart()
        break
    }
  })

  function draw(now: number) {
    const dt = Math.min(0.2, Math.max(0, (now - last) / 1000))
    last = now
    if (!paused) {
      accumulator += dt * hz
      const ticks = Math.floor(accumulator)
      accumulator -= ticks
      simulate(stop === undefined ? ticks : Math.min(ticks, stop - state().tick))
    }
    if (viewer.draw(state(), seat, dt)) frames++
    if (now - since > 1000) {
      fps = Math.round((frames * 1000) / (now - since))
      since = now
      frames = 0
    }
    requestAnimationFrame(draw)
  }
  load((simulation && trials.find((t) => t.setup.dynamics)) || trials[0])
  Object.assign(window, {
    court: {
      load,
      select: (index: number) => load(trials[index]),
      rooms: trials.map((t) => t.title),
      actor,
      observe: () => structuredClone(state()),
      archive,
      open: openRecording,
      seek,
      latest: live,
      choose,
      frame: frameView,
      camera: () => ({ eye: lens.camera.position.toArray(), focus: lens.focus.toArray() }),
      pause: () => pause(),
      play,
      advance,
      restart,
      stats,
    },
  })
  overlay.hidden = true
  document.body.dataset.ready = 'true'
  requestAnimationFrame(draw)
}
init().catch((e) => {
  console.error(e)
  overlay.textContent =
    'The gallery needs WebGL 2 and the local consort model. Check both and reload.'
})
