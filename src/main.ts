import './style.css'
import {
  Box3,
  NeutralToneMapping,
  PCFShadowMap,
  Plane,
  Raycaster,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import {
  createIcons,
  Users,
  ChevronDown,
  Scan,
  Pause,
  Play,
  Flower2,
  Footprints,
  Ear,
  HandHeart,
  Clapperboard,
  Rotate3d,
  Move,
  Mouse,
  MousePointer2,
  PanelsTopLeft,
} from 'lucide'
import { Gallery } from './art/set.ts'
import { DepthOfField } from './art/depth.ts'
import { Target } from './art/target.ts'
import { Lens } from './view.ts'
import type { Shot } from './view.ts'
import { Cast } from './cast.ts'
import type { Count } from './cast.ts'
import { hall, hook, atStand, barriers } from './core/plan.ts'
import type { Command } from './core/actor.ts'
import { Rehearsal } from './core/rehearsal.ts'
import { perceive } from './core/senses.ts'
import { compose } from './shots.ts'
import { loadModel } from './motion/rig.ts'

const $ = <T extends HTMLElement = HTMLElement>(s: string) => document.querySelector<T>(s)!
const buttons = (s: string) => Array.from(document.querySelectorAll<HTMLButtonElement>(s))
const canvas = $<HTMLCanvasElement>('#court')
const icons = {
  Users,
  ChevronDown,
  Scan,
  Pause,
  Play,
  Flower2,
  Footprints,
  Ear,
  HandHeart,
  Rotate3d,
  Move,
  Mouse,
  MousePointer2,
  PanelsTopLeft,
  Clapperboard,
}
createIcons({ icons, nameAttr: 'data-icon' })
const app = $('#app'),
  overlay = $('#load'),
  population = $('#population'),
  castButton = $('#cast')
const views = buttons('[data-view]'),
  actions = buttons('[data-action]'),
  counts = buttons('[data-count]')
const sachet = $<HTMLButtonElement>('#sachet'),
  pause = $('#pause'),
  spin = $('#spin')
const display = $('#performance'),
  showStats = $<HTMLInputElement>('#show-stats')
const text = $('#message')
const step = 1 / 60
let messageTimer = 0
function message(s: string) {
  clearTimeout(messageTimer)
  text.textContent = s
  text.classList.add('visible')
  messageTimer = window.setTimeout(() => text.classList.remove('visible'), 1900)
}
function pressed(b: HTMLElement, on: boolean) {
  b.setAttribute('aria-pressed', String(on))
}
function panel(open: boolean) {
  population.hidden = !open
  castButton.setAttribute('aria-expanded', String(open))
}
function clean(hide: boolean) {
  app.classList.toggle('clean', hide)
  $('#restore').hidden = !hide
  panel(false)
}
function showError(e: unknown) {
  console.error(e)
  overlay.hidden = false
  overlay.textContent =
    'The gallery could not open. Check that WebGL 2 and the local consort model are available, then reload.'
}

async function init() {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.06
  const lens = new Lens(canvas)
  const set = new Gallery()
  const depth = new DepthOfField(renderer)
  const target = new Target()
  const gltf = await loadModel(import.meta.env.BASE_URL + 'models/consort.glb')
  const cast = new Cast(gltf.scene)
  const actor = cast.lead.actor
  const rehearsal = new Rehearsal()
  set.scene.add(cast.group, target.group)

  let redrawUntil = 0
  function requestRedraw() {
    redrawUntil = performance.now() + 1450
  }
  function resize() {
    const w = canvas.clientWidth || 1,
      h = canvas.clientHeight || 1
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(2430000 / (w * h))))
    renderer.setSize(w, h, false)
    lens.resize(w, h)
    requestRedraw()
  }
  window.addEventListener('resize', resize)
  resize()
  let paused = false,
    accumulator = 0,
    guided = false
  const keys = new Set<string>()
  function freeze(on: boolean) {
    if (paused === on) return
    paused = on
    accumulator = 0
    requestRedraw()
    if (on) keys.clear()
    pause.title = (on ? 'Resume' : 'Pause') + ' (Space)'
    pause.setAttribute('aria-label', on ? 'Resume' : 'Pause')
    $('#play-icon').hidden = !on
    $('#pause-icon').hidden = on
  }
  function orbit(on: boolean) {
    guided = false
    requestRedraw()
    lens.spin = on
    pressed(spin, on)
  }
  function frame(mode: Shot) {
    if (!['portrait', 'figure', 'gallery'].includes(mode)) return
    orbit(false)
    for (const b of views) pressed(b, b.dataset.view === mode)
    lens.frame(mode, actor.yaw, cast.count > 1)
  }
  function populationSize(n: Count) {
    if (![1, 5, 10].includes(n)) return
    cast.resize(n)
    cast.pose()
    $('#number').textContent = String(n)
    for (const b of counts) pressed(b, Number(b.dataset.count) === n)
    panel(false)
    frame(n > 1 ? 'gallery' : 'figure')
  }
  let previous = ''
  function reflect() {
    const status = actor.action + actor.carrying + actor.cue + rehearsal.active
    if (previous === status) return
    previous = status
    pressed($('#scene'), rehearsal.active)
    $('#scene span').textContent = rehearsal.active ? 'Stop scene' : 'Watch scene'
    const exchange = actor.cue === 'take' || actor.cue === 'return'
    const transfer = exchange ? actor.cue! : actor.carrying ? 'return' : 'take'
    sachet.dataset.action = transfer
    $('#sachet span').textContent = transfer === 'return' ? 'Return sachet' : 'Take sachet'
    const current =
      actor.action === 'walk' ? 'stroll' : actor.action === 'face' ? 'idle' : actor.action
    for (const b of actions) pressed(b, b.dataset.action === current)
  }
  function act(cmd: Command): boolean {
    if (!actor.command(cmd)) return false
    rehearsal.stop()
    if (guided) frame('figure')
    if (cmd.action === 'walk') target.show(actor.time, cmd)
    else target.group.visible = false
    reflect()
    return true
  }

  function perform(cmd: Command) {
    keys.clear()
    if (act(cmd)) {
      if (
        !lens.detached &&
        cast.count === 1 &&
        ['take', 'return', 'walk', 'stroll'].includes(cmd.action)
      )
        lens.follow()
      freeze(false)
    } else if (cmd.action === 'walk') message('Choose a clear spot on the paving.')
  }
  function rehearse(direct = !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    keys.clear()
    if (cast.count !== 1) populationSize(1)
    target.group.visible = false
    rehearsal.start(actor)
    set.sachet.reset()
    frame('figure')
    lens.frame('figure', 0.48)
    guided = direct
    pose(0)
    draw(0, true)
    freeze(false)
  }
  function toggleScene() {
    if (rehearsal.active) perform({ action: 'idle' })
    else rehearse()
  }
  $('#scene').onclick = toggleScene
  for (const b of views) b.onclick = () => frame(b.dataset.view as Shot)
  for (const b of counts) b.onclick = () => populationSize(Number(b.dataset.count) as Count)
  for (const b of actions)
    b.onclick = () => {
      if (b === sachet && actor.cue === b.dataset.action) return
      perform({
        action: b.dataset.action as 'idle' | 'listen' | 'bow' | 'take' | 'return' | 'stroll',
      })
    }
  castButton.onclick = () => panel(population.hidden)
  showStats.onchange = () => {
    display.hidden = !showStats.checked
    requestRedraw()
  }
  document.addEventListener('pointerdown', (e) => {
    const clicked = e.target as Node
    if (!population.contains(clicked) && !castButton.contains(clicked)) panel(false)
  })
  pause.onclick = () => freeze(!paused)
  spin.onclick = () => orbit(!lens.spin)
  $('#clean').onclick = () => clean(true)
  $('#restore').onclick = () => clean(false)
  lens.onManual = () => orbit(lens.spin)

  // Picking uses the horizontal court plane and the physical stand. The route
  // planner rejects taps on forbidden space even when a wall is cut away.
  const ray = new Raycaster(),
    mouse = new Vector2(),
    hit = new Vector3()
  const plane = new Plane(new Vector3(0, 1, 0), 0)
  const stand = new Box3(
    new Vector3(barriers.stand.left, 0, barriers.stand.far),
    new Vector3(barriers.stand.right, 1.22, barriers.stand.near),
  )
  lens.onTap = (x, y) => {
    const rect = canvas.getBoundingClientRect()
    mouse.set(((x - rect.left) / rect.width) * 2 - 1, 1 - (2 * (y - rect.top)) / rect.height)
    ray.setFromCamera(mouse, lens.camera)
    if (ray.ray.intersectBox(stand, hit) && ray.ray.origin.distanceTo(hit) < 32) {
      if (actor.cue !== 'take' && actor.cue !== 'return')
        perform({ action: actor.carrying ? 'return' : 'take' })
    } else if (ray.ray.intersectPlane(plane, hit)) {
      perform({ action: 'walk', x: hit.x, z: hit.z })
    }
  }

  const movement = [
    'KeyW',
    'KeyA',
    'KeyS',
    'KeyD',
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
  ]
  const down = (a: string, b: string) => Number(keys.has(a) || keys.has(b))
  function direction() {
    if (!keys.size) return
    const x = down('ArrowRight', 'KeyD') - down('ArrowLeft', 'KeyA')
    const z = down('ArrowDown', 'KeyS') - down('ArrowUp', 'KeyW')
    const c = Math.cos(lens.heading),
      s = Math.sin(lens.heading)
    return { x: x * c + z * s, z: z * c - x * s }
  }
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return
    if (movement.includes(e.code)) {
      e.preventDefault()
      if (!keys.size) {
        rehearsal.stop()
        orbit(false)
        lens.follow()
        target.group.visible = false
        freeze(false)
      }
      keys.add(e.code)
    } else if (!e.repeat) {
      switch (e.code) {
        case 'Escape':
          if (!population.hidden) {
            panel(false)
            castButton.focus()
          } else if (app.classList.contains('clean')) clean(false)
          else {
            orbit(false)
            act({ action: 'idle' })
          }
          break
        case 'KeyO':
          orbit(!lens.spin)
          break
        case 'KeyR':
          toggleScene()
          break
        case 'KeyH':
          clean(!app.classList.contains('clean'))
          break
        case 'Digit1':
          frame('portrait')
          break
        case 'Digit2':
          frame('figure')
          break
        case 'Digit3':
          frame('gallery')
          break
        case 'Space':
          if (e.target === showStats) return
          e.preventDefault()
          freeze(!paused)
          break
      }
    }
  })
  window.addEventListener('keyup', (e) => keys.delete(e.code))
  window.addEventListener('blur', () => keys.clear())

  // The browser, an external controller, and deterministic capture all supply
  // input to the same 60 Hz world. The camera remains free while it is paused.
  function simulate() {
    rehearsal.tick(actor)
    actor.tick(step, direction())
    cast.tick(step)
  }
  function pose(dt: number) {
    const grip = cast.pose()
    set.sachet.move(actor.carrying ? grip : null, actor.yaw, dt)
    target.tick(actor.time)
    reflect()
  }
  function draw(dt: number, immediate = false) {
    if (!rehearsal.active) guided = false
    if (guided) compose(lens, actor)
    lens.tick(dt, actor, immediate || guided, cast.head)
    set.tick(actor.time, lens.camera.position, lens.focus)
    depth.render(
      renderer,
      set.scene,
      lens.camera,
      lens.camera.position.distanceTo(lens.focus),
      cast.count === 1,
    )
  }
  pose(0)
  draw(0, true)
  let fps = 0,
    last = performance.now(),
    frames = 0,
    since = last
  function stats() {
    const { calls, triangles } = renderer.info.render
    return {
      fps,
      casts: cast.count,
      drawCalls: calls,
      triangles,
      trianglesPerModel: gltf.triangles,
      width: canvas.width,
      height: canvas.height,
    }
  }
  function advance(seconds: number) {
    if (!paused || !Number.isFinite(seconds) || seconds < 0 || seconds > 60) return false
    const n = Math.round(seconds / step)
    for (let i = 0; i < n; i++) {
      simulate()
      pose(step)
      lens.tick(step, actor, false, cast.head)
    }
    draw(0)
    return true
  }
  const court = {
    act,
    rehearse,
    observe: () => ({
      ...actor.state,
      paused,
      rehearsing: rehearsal.active,
      hook: actor.carrying ? null : { ...hook },
      stand: { ...atStand },
      gate: { x: hall.arch.x, z: hall.arch.z },
    }),
    perceive: () => perceive(actor),
    camera: () => ({
      eye: lens.camera.position.toArray(),
      focus: lens.focus.toArray(),
      detached: lens.detached,
    }),
    stats,
    frame,
    population: populationSize,
    pause: () => freeze(true),
    resume: () => freeze(false),
    advance,
  }
  Object.assign(window, { court })
  document.addEventListener('visibilitychange', () => {
    last = performance.now()
    since = last
    frames = 0
    keys.clear()
  })
  canvas.addEventListener('webglcontextlost', () => {
    freeze(true)
    overlay.textContent = 'Waiting for graphics to reconnect'
    overlay.hidden = false
  })
  canvas.addEventListener('webglcontextrestored', () => {
    overlay.hidden = true
    requestRedraw()
  })
  overlay.hidden = true
  document.body.dataset.ready = 'true'
  renderer.setAnimationLoop((now: number) => {
    if (document.hidden) return
    const dt = Math.max(0, Math.min((now - last) / 1000, 0.1))
    last = now
    // Stop submitting frames once the paused camera has settled.
    if (paused && !lens.spin && now > redrawUntil) {
      if (fps) {
        fps = 0
        frames = 0
        display.textContent = 'Paused'
      }
      since = now
      return
    }
    if (!paused) {
      accumulator += dt
      while (accumulator >= step) {
        simulate()
        pose(step)
        accumulator -= step
      }
    }
    draw(dt)
    frames++
    if (now - since >= 600) {
      fps = Math.round((frames * 1000) / (now - since))
      since = now
      frames = 0
      if (!display.hidden) {
        display.textContent =
          fps +
          ' fps · ' +
          stats().drawCalls +
          ' draws · ' +
          Math.round(stats().triangles / 1000) +
          'k triangles'
      }
    }
  })
}
init().catch(showError)
