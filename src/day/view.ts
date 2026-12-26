import './style.css'
import { hz } from '../core/gait.ts'
import { feltWork } from '../world/effort.ts'
import { use, edit, configuration, rememberLesson } from './setup.ts'
import { ActionCamera } from './camera.ts'
import { originOf } from './origin.ts'
import { receipts } from './usage.ts'
import { connect } from './live.ts'
import { library } from './library.ts'
import { entries, speakingTime, type Line } from './journal.ts'
import { audience } from './audience.ts'
import { Listener } from './listener.ts'
import { Monitor } from './sound.ts'
import {
  createIcons,
  Flower2,
  Hand,
  Clapperboard,
  Video,
  FolderOpen,
  SlidersHorizontal,
  Maximize2,
  Minimize2,
  X,
  Pause,
  Play,
  RotateCcw,
  Columns3,
  Landmark,
  PersonStanding,
  ScanFace,
  ScanEye,
  NotebookText,
  Download,
  MessagesSquare,
  Volume2,
  VolumeX,
} from 'lucide'
import { artworkReady } from '../art/paint.ts'
import { loadModel } from '../motion/rig.ts'
import { Eyes } from '../perception/eyes.ts'
import { Viewer } from '../viewer.ts'
import type { Shot } from '../view.ts'
import type { State } from '../world/types.ts'
import { cast } from './room.ts'
import type { Rounds } from './rounds.ts'
import { localStart, playLocally, type Start } from './resume.ts'
import { Practice } from './practice.ts'
import { direct } from './direct.ts'
import { type Belief, type Profile, Replay, type Tape, type Turn } from './tape.ts'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.querySelector<T>(id)!
const icons = () =>
  createIcons({
    icons: {
      Flower2,
      Hand,
      Clapperboard,
      Video,
      FolderOpen,
      SlidersHorizontal,
      Maximize2,
      Minimize2,
      X,
      Pause,
      Play,
      RotateCcw,
      Columns3,
      Landmark,
      PersonStanding,
      ScanFace,
      ScanEye,
      NotebookText,
      Download,
      MessagesSquare,
      Volume2,
      VolumeX,
    },
    nameAttr: 'data-icon',
  })
const clock = (tick: number) =>
  [Math.floor(tick / 3600), Math.floor(tick / 60) % 60]
    .map((n) => String(n).padStart(2, '0'))
    .join(':')
const accents = ['#bad7ff', '#99e1c8', '#f29ab0', '#f1cc7a', '#c4a1e7']
function labelTint(profile: Profile, seat: number) {
  const rgb = profile.fabric
  if (rgb === undefined) return accents[seat]
  const lighter = (shift: number) => Math.round(120 + (((rgb >>> shift) & 255) * 135) / 255)
  return 'rgb(' + lighter(16) + ', ' + lighter(8) + ', ' + lighter(0) + ')'
}
const pressed = (el: HTMLElement, value: boolean) => el.setAttribute('aria-pressed', String(value))
const editor = $<HTMLDialogElement>('#settings')
async function start() {
  icons()
  const [{ scene }] = await Promise.all([loadModel('/models/consort-day.glb'), artworkReady])
  const viewer = new Viewer($('#garden'), scene)
  const lens = viewer.lens
  const seek = $<HTMLInputElement>('#seek'),
    journal = $('#journal'),
    filter = $<HTMLInputElement>('#filter'),
    panel = $('#inspector'),
    eye = $<HTMLImageElement>('#eye')
  const shots = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-shot]'))
  const embedded = $('#episode')
  let tape: Tape | undefined = embedded ? JSON.parse(embedded.textContent!) : undefined
  if (tape) use(tape.cast, tape.setting)
  let eyes: Eyes | undefined, rounds: Rounds | undefined, replay: Replay | undefined
  let colors = accents
  let residents: Profile[] = cast,
    state: State,
    seat = 0,
    paused = false,
    speed = 1,
    inspection = -1
  let last = performance.now(),
    acc = 0,
    redraw = true
  let captions = '',
    current: Turn | undefined
  const spectatorHint = $('#hint').textContent!
  let trackFace = false,
    first = false,
    lastView = -1
  let localEyes: Eyes | undefined
  let listening: Listener
  const sound = new Monitor()
  const monitor = $<HTMLButtonElement>('#sound')
  const soundLabel = () => {
    monitor.title =
      (sound.on ? 'Mute' : 'Listen to') +
      ' footsteps, sliding and impacts · ' +
      residents[seat].role +
      ' (M)'
    monitor.setAttribute('aria-label', monitor.title)
  }
  monitor.hidden = typeof AudioContext === 'undefined'
  monitor.onclick = async () => {
    monitor.disabled = true
    try {
      await sound.toggle()
      monitor.innerHTML = sound.on ? '<i data-icon="volume-2"></i>' : '<i data-icon="volume-x"></i>'
      icons()
      pressed(monitor, sound.on)
      soundLabel()
    } catch {
      monitor.title = 'Audio unavailable in this browser'
      monitor.setAttribute('aria-label', monitor.title)
    } finally {
      monitor.disabled = false
    }
  }
  let practice: Practice | undefined
  const control = direct(
    () => practice,
    () => state,
    personalCamera,
  )
  function personalCamera() {
    if (!eyes) {
      eyes = new Eyes(scene)
      const canvas = eyes.renderer.domElement
      canvas.id = 'sight'
      canvas.hidden = true
      canvas.setAttribute('aria-label', 'First-person camera')
      $('#garden').after(canvas)
      eyes.arrange(state)
    }
    return eyes
  }
  function firstPerson(on: boolean) {
    if (on === first) return
    first = on
    if (!on && practice?.seat !== undefined) guide(false)
    if (on) {
      setAuto(false)
      trackFace = false
      if (innerWidth <= 640) {
        if (!panel.hidden) inspect()
        closeLog()
      }
      shots.forEach((b) => pressed(b, false))
      personalCamera()
    }
    if (eyes) eyes.renderer.domElement.hidden = !on
    pressed($('#first'), on)
    $('#hint').textContent = on
      ? 'Only audible lines · Arrow keys to change residents · F to leave first person'
      : spectatorHint
    inspection = lastView = -1
    captions = ''
    redraw = true
  }
  function guide(on: boolean, keepMotion = false) {
    if (!practice || receiving) return
    if (on) {
      if (!panel.hidden) inspect()
      firstPerson(true)
      control.join(seat, keepMotion)
      $('#hint').textContent =
        'WASD walk · Shift + WASD keep facing · Q/E turn · X stop · Enter speak · G watch'
      $('#mode').textContent = 'Local control · No calls'
      $('#saveLocal').hidden = false
    } else {
      control.join(undefined)
      $('#mode').textContent = preview
        ? 'Movement preview · No calls'
        : 'Scripted example · No calls'
    }
    captions = ''
    inspection = lastView = -1
  }
  const auto = new ActionCamera()
  let automatic = false
  function setAuto(on: boolean) {
    automatic = on
    auto.reset()
    if (on) firstPerson(false)
    pressed($('#auto'), on)
    if (on) {
      trackFace = false
      viewer.exterior(false)
      lens.maxHeight = 14
      shots.forEach((b) => pressed(b, false))
    }
  }
  function dispatch() {
    const aim = auto.follow(state, seat, lens.camera.aspect < 0.88)
    if (aim.seat !== seat) choose(aim.seat, false)
    if (aim.cut) {
      viewer.frame('figure', state, seat)
      redraw = true
    }
    lens.direct(aim.height, aim.yaw, aim.tilt, aim.x, aim.y, aim.z)
  }
  function shot(mode: Shot | 'estate', snap = false) {
    if (state.floor && mode === 'estate') return
    firstPerson(false)
    setAuto(false)
    trackFace = mode === 'portrait'
    const exterior = mode === 'estate'
    viewer.exterior(exterior)
    lens.maxHeight = exterior ? 23 : 14
    viewer.frame(mode === 'estate' ? 'gallery' : mode, state, seat)
    if (mode === 'gallery' && !state.floor) lens.direct(4.06, 0.083, 0.116, 1.32, 0.53, 0.68)
    if (mode === 'estate') lens.direct(15.5, 0.93, 0.69, 1.1, 1.9, -2.1)
    if (mode === 'figure') lens.direct(3.05, state.people[seat].yaw - 0.63, 0.16)
    shots.forEach((b) => pressed(b, b.dataset.shot === mode))
    redraw = snap
  }
  function pause(on: boolean) {
    if (on) {
      practice?.dropKeys()
      sound.flush()
    }
    paused = on
    acc = 0
    last = performance.now()
    $('#play').innerHTML = on ? '<i data-icon="play"></i>' : '<i data-icon="pause"></i>'
    icons()
  }
  function choose(i: number, follow = true) {
    if (i !== seat) sound.flush()
    seat = i
    soundLabel()
    if (practice?.seat !== undefined && practice.seat !== seat) control.join(seat)
    inspection = -1
    current = undefined
    Array.from($('#people').children).forEach((b, k) => pressed(b as HTMLElement, i === k))
    $('#role').textContent = residents[i].role
    $('#goal').textContent = residents[i].goal
    if (innerWidth <= 640)
      $('#people').children[i]?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    lastView = -1
    if (follow && !first) shot(lens.shot === 'portrait' ? 'portrait' : 'figure', true)
  }
  let preview: Start | undefined
  let origin: { tick: number; seat: number } | undefined
  function load(recording?: Tape, local?: Start) {
    sound.flush()
    const session = recording ? new Replay(recording) : undefined
    const habits = session ? undefined : playLocally(local)
    if (!local?.moment) origin = undefined
    control.join(undefined)
    preview = local
    replay = session
    rounds = habits
    if (habits && (habits.minds.length > 1 || habits.minds[0].repeat))
      habits.observe((localEyes ??= new Eyes(scene)))
    practice = habits ? new Practice(habits) : undefined
    $('#guide').hidden = !practice
    $('#saveLocal').hidden = !habits?.minds.some((m) => m.repeat)
    state = replay ? replay.at(replay.start) : rounds!.world.state
    $('h1').textContent = document.title =
      recording?.title || local?.setting?.title || 'A day at court'
    $('[data-shot=estate]').hidden = !!state.floor
    $('[data-shot=gallery] span').textContent = state.floor ? 'Room' : 'Court'
    residents = recording?.cast ?? local?.residents ?? cast
    colors = residents.map(labelTint)
    closeLog()
    filter.value = ''
    $('#log').hidden = !replay
    captions = ''
    $('#voices').replaceChildren()
    $('#people').replaceChildren(
      ...residents.map((p, i) => {
        const b = document.createElement('button')
        const dot = document.createElement('b')
        dot.style.background = colors[i]
        if (p.routine) b.title = p.role + ' · Local routine'
        b.append(dot, p.role)
        b.onclick = () => choose(i)
        return b
      }),
    )
    $('#local').hidden = !replay
    $('#record').hidden = !!replay || !tape
    $('#timeline').hidden = seek.hidden = !replay
    $('#continue').hidden = !!state.floor && !recording?.setting
    seek.min = String(replay?.start ?? 0)
    seek.max = String(replay?.end ?? 0)
    $('#mode').textContent = replay
      ? (recording!.local
          ? 'Local replay'
          : recording!.usage.model === 'recorded'
            ? 'Rehearsal'
            : 'Agent replay') + ' · No calls'
      : local
        ? 'Movement preview · No calls'
        : 'Scripted example · No calls'
    viewer.arrange(state)
    listening = new Listener(residents, state, recording)
    eyes?.arrange(state)
    choose(0, false)
    shot('gallery', true)
    if (recording?.usage.model && recording.usage.model !== 'recorded') setAuto(true)
    pause(false)
  }
  let receiving = false
  if (document.querySelector('meta[name="local-court"]')) {
    connect(configuration, (next, running, label, restore) => {
      if (next && tape !== next) {
        tape = next
        if (restore && !editor.open) use(next.cast, next.setting)
        load(next)
      }
      receiving = running
      $<HTMLButtonElement>('#continue').disabled = running
      $('#mode').textContent = label
      if (replay && next) {
        seek.max = String(replay.end)
        inspection = -1
        if (!journal.hidden) listEntries()
      }
      if (running && practice?.seat !== undefined) {
        control.join(undefined)
        shot('figure', true)
      }
      for (const id of [
        'local',
        'open',
        'restart',
        'preview',
        'record',
        'guide',
        'asRole',
        'demonstrate',
      ])
        $<HTMLButtonElement>('#' + id).disabled = running
    })
  }
  function jump(tick: number) {
    if (!replay) return
    sound.flush()
    state = replay.at(tick)
    auto.reset()
    inspection = -1
    redraw = true
    acc = 0
  }
  function toggle() {
    if (replay && !receiving && state.tick === replay.end) jump(replay.start)
    pause(!paused)
  }
  function inspect() {
    closeLog()
    panel.hidden = !panel.hidden
    pressed($('#inspect'), !panel.hidden)
    inspection = -1
  }
  function closeLog() {
    journal.hidden = true
    pressed($('#log'), false)
  }
  function earshot(line: Line, anchor: HTMLElement) {
    if (!replay || residents.length < 2) return
    const section = document.createElement('section')
    section.id = 'earshot'
    const heading = document.createElement('h3')
    heading.textContent = 'Within earshot'
    section.append(heading)
    const rows = audience(replay.tape, line)
    if (!rows) {
      section.append('Waiting for the end of the line.')
    } else {
      const labels = {
        words: 'All words',
        part: 'Some words',
        none: 'Out of range',
        overlap: 'Voices overlapped',
        faint: 'Voice only',
      }
      for (const row of rows) {
        const b = document.createElement('button')
        const role = document.createElement('b')
        role.style.color = colors[row.seat]
        role.textContent = residents[row.seat].role
        b.title = 'Follow ' + role.textContent
        const note = document.createElement('div')
        note.textContent = labels[row.sound]
        b.dataset.delivery = row.sound
        b.append(role, note)
        if (row.sound === 'part') {
          const words = document.createElement('q')
          words.textContent = row.text
          b.append(words)
        }
        b.onclick = () => {
          jump(row.at + (first && !state.pacedSpeech ? 1 : 0))
          choose(row.seat)
          pause(true)
          closeLog()
        }
        section.append(b)
      }
      const foot = document.createElement('p')
      foot.textContent =
        'Select a listener to follow them. Hearing words does not guarantee understanding.'
      section.append(foot)
    }
    anchor.after(section)
    anchor.scrollIntoView({ block: 'start' })
  }
  function listEntries() {
    if (!replay) return
    const needle = filter.value.trim().toLocaleLowerCase()
    const list = $('#entries')
    const buttons = []
    for (const event of entries(replay.tape)) {
      const { seat: i, tick, words, kind } = event
      const role = residents[i].role
      if (needle && !(role + ' ' + words + ' ' + kind).toLocaleLowerCase().includes(needle))
        continue
      const button = document.createElement('button')
      const head = document.createElement('small')
      const time = document.createElement('time')
      time.textContent = clock(tick)
      head.textContent = role + (kind === 'normal' ? '' : ' · ' + kind)
      if (event.preparedAt !== undefined)
        head.textContent += ' · Waited ' + ((tick - event.preparedAt) / 60).toFixed(1) + ' s'
      head.style.color = colors[i]
      button.append(time, head, document.createTextNode(words))
      button.dataset.tick = String(tick)
      button.dataset.kind = kind
      button.onclick = () => {
        pause(true)
        jump(tick)
        choose(i)
        list.querySelector('#earshot')?.remove()
        for (const child of list.children) pressed(child as HTMLElement, child === button)
        if (kind !== 'contact') earshot(event, button)
        else if (window.innerWidth <= 640) closeLog()
      }
      buttons.push(button)
    }
    list.replaceChildren(...buttons)
    if (!buttons.length)
      list.textContent = needle ? 'No matches.' : 'No conversations or exchanges yet.'
  }
  filter.oninput = listEntries
  $('#log').onclick = () => {
    if (!journal.hidden) return closeLog()
    if (!panel.hidden) inspect()
    journal.hidden = false
    pressed($('#log'), true)
    listEntries()
  }
  $('#closeLog').onclick = closeLog
  function hide() {
    $('main').hidden = !$('main').hidden
    $('#restore').hidden = !$('main').hidden
  }
  function messages() {
    const now = state.tick
    if (first) {
      const heard = listening.at(now, seat)
      const label = JSON.stringify(heard)
      if (captions === label) return
      captions = label
      $('#voices').replaceChildren(
        ...heard.map((line) => {
          const span = document.createElement('div'),
            name = document.createElement('strong')
          span.className = 'heard'
          name.textContent = line.label
          span.append(name, line.text)
          return span
        }),
      )
      return
    }
    const lines: { seat: number; tick: number; text: string }[] = []
    if (replay) {
      for (const t of replay.tape.turns) {
        const start = t.result.spokeAt ?? t.tick
        if (
          t.speech &&
          t.result.status === 'finished' &&
          t.result.spoken !== false &&
          start <= now &&
          now - start < speakingTime(t.speech.text)
        )
          lines.push({ seat: t.seat, tick: start, text: t.speech.text })
      }
      lines.sort((a, b) => a.tick - b.tick)
    } else
      for (const e of rounds!.world.events)
        if (e.kind === 'voice' && now - e.tick < 192)
          lines.push({
            seat: state.people.findIndex((p) => p.id === e.actor),
            text: e.voice.text,
            tick: e.tick,
          })
    const key = JSON.stringify(lines)
    if (key === captions) return
    captions = key
    $('#voices').replaceChildren(
      ...lines.slice(-2).map((l) => {
        const p = document.createElement('button'),
          b = document.createElement('strong')
        b.textContent = residents[l.seat].role
        b.style.color = colors[l.seat]
        p.append(b, l.text)
        p.onclick = () => choose(l.seat)
        p.title = 'Follow ' + residents[l.seat].role
        return p
      }),
    )
  }
  function info() {
    const now = state.tick
    const body = state.people[seat]
    if (panel.hidden || $('main').hidden) return
    const turns = replay?.tape.turns.filter((t) => t.seat === seat && t.tick <= now)
    const turn = turns?.at(-1)
    const onset = turn?.result.spokeAt
    const changed =
      inspection === -1 ||
      current !== turn ||
      (onset !== undefined && inspection < onset && now >= onset)
    if (!changed && now - inspection < 15) return
    current = turn
    inspection = now
    const source = originOf(residents[seat], {
      tape: replay?.tape,
      recording: receiving,
      preset: !preview,
      guided: practice?.seat === seat,
      demonstrating: !!practice?.example,
    })
    $('#sourceLabel').textContent = source.name
    $('#sourceDetail').textContent = source.basis
    $('#goalLabel').textContent = source.goal ? 'Private goal' : 'Goal text · inactive'
    $('#hands').textContent =
      state.items
        .filter((i) => 'owner' in i.location && i.location.owner === body.id)
        .map((i) => i.label)
        .join(', ') || 'Empty hands'
    $('#exertion').hidden = !body.work
    if (body.work) {
      const sensations = feltWork(body.work)
      $('#exertion p').textContent = sensations ? sensations.join(' · ') : 'At ease'
    }
    const stage = body.active?.order
    if (stage)
      $('#hands').textContent +=
        ' · ' + body.active!.command.action + ' ' + stage.index + '/' + stage.total
    const notes = $('#notes')
    const focus = $('#focus')
    const heading = (section: HTMLElement, text: string) => {
      const h = document.createElement('h3')
      h.textContent = text
      section.append(h)
    }
    const line = (time: number, text: string, section = notes) => {
      const p = document.createElement('p'),
        s = document.createElement('small')
      s.textContent = clock(time)
      p.append(s, text)
      section.append(p)
    }
    const describe = (d: { speaker?: string; similarVoiceAt?: number; words?: string }) =>
      (d.speaker ??
        (d.similarVoiceAt == null
          ? 'A voice'
          : 'Sounds like the voice at ' + clock(d.similarVoiceAt))) +
      ' · ' +
      d.words
    const rememberFacing = (cue?: Turn['possibleFrontalView']) => {
      if (!cue) return
      heading(focus, 'Face in view')
      line(cue.tick, 'Possibly facing me · ' + cue.where, focus)
    }
    const rememberMotion = (motion?: Turn['briefMotion']) => {
      if (!motion) return
      const { peak, pattern, where } = motion
      heading(focus, 'Brief movement in view')
      line(peak, pattern + ' · ' + where, focus)
    }
    const rememberStops = (stops?: Turn['recentStops']) => {
      if (!stops?.length) return
      heading(focus, 'Recent stops')
      for (const { tick, place, heardSpeech } of stops) {
        line(tick, place, focus)
        if (heardSpeech)
          line(
            heardSpeech.tick,
            heardSpeech.speaker
              ? 'Heard a familiar voice · ' + heardSpeech.speaker
              : 'Heard speech here',
            focus,
          )
      }
    }
    const route = (reason: NonNullable<Turn['routeReason']>, place: string) =>
      ({
        stay: 'Planned visit',
        resume: 'Returning to finish a visit',
        rest: 'Seeking a rest',
        preferred: 'Favorite place',
        explore: 'Exploring',
        quiet: 'Seeking quiet',
        company: 'Returning for company',
        return: 'Revisiting',
      })[reason] +
      ' · ' +
      place
    if (turns) {
      if (!changed) return
      const beliefLine = (b: Belief) => {
        const source = b.origin
        const when = source?.tick != null ? clock(source.tick) : ''
        const former = b.revises && turns.find((t) => t.belief?.ref === b.revises)
        return [
          b.confidence,
          b.about,
          b.claim,
          source && [source.kind, source.speaker, when].filter(Boolean).join(' '),
          former && 'Revises ' + clock(former.tick),
        ]
          .filter(Boolean)
          .join(' · ')
      }
      eye.hidden = !turn?.image
      if (turn?.image) eye.src = turn.image.png
      $('#exposure').textContent = replay?.tape.local
        ? 'Local recording · F for the resident’s view'
        : turn?.image
          ? 'Decision image · ' + clock(turn.image.tick)
          : turn
            ? 'No saved view for this turn'
            : 'Awaiting first decision'
      $('#current').textContent = replay?.tape.local
        ? 'Last recorded input'
        : source.goal
          ? 'Last model decision'
          : 'Last local decision'
      $('#activity').textContent =
        turn?.thought ||
        (turn?.routeReason && turn?.action?.place && route(turn.routeReason, turn.action.place)) ||
        turn?.action?.action ||
        (turn?.result.prepared && (onset === undefined || onset > now)
          ? 'Waiting for a pause'
          : turn?.speech?.text) ||
        'No report'
      focus.replaceChildren()
      rememberMotion(turn?.briefMotion)
      rememberFacing(turn?.possibleFrontalView)
      if (turn?.possibleAddress) {
        const { heardAt, bearing } = turn.possibleAddress
        heading(focus, 'Heard a familiar form of address')
        line(heardAt, 'Possibly meant for me · ' + bearing, focus)
      }
      rememberStops(turn?.recentStops)
      if (turn?.result.prepared) {
        heading(focus, 'Speech')
        if (onset === undefined || onset > now) line(turn.tick, 'Waiting for a pause', focus)
        else line(onset, 'Began after ' + ((onset - turn.tick) / 60).toFixed(1) + ' s', focus)
      }
      if (turn?.earlierImage) {
        const earlier = turn.earlierImage
        heading(focus, 'Earlier picture in this decision')
        line(
          earlier.tick,
          ((turn.image!.tick - earlier.tick) / 60).toFixed(2) + ' s before the latest view',
          focus,
        )
        const old = document.createElement('img')
        old.alt = 'Earlier view in the same decision'
        old.src = earlier.png
        focus.append(old)
      }
      if (turn?.action?.retrace) {
        heading(focus, 'Remembered route')
        line(turn.tick, 'Retracing steps toward view ' + turn.action.retrace, focus)
      }
      const steps = turn?.action?.sequence
      if (turn?.action?.action === 'sequence' && Array.isArray(steps)) {
        heading(focus, 'Intended movement')
        line(turn.tick, steps.map((s) => s.action).join(' → '), focus)
      }
      const prediction = turn?.prediction
      if (prediction) {
        heading(focus, 'Hand feedback at decision')
        for (const grip of [prediction, prediction.receiving]) {
          if (!grip) continue
          const feedback = document.createElement('p')
          feedback.textContent = [
            grip.hand + ' hand',
            'expected ' + grip.expected,
            'felt ' + grip.felt,
          ].join(' · ')
          focus.append(feedback)
        }
        const comparison = document.createElement('p')
        comparison.textContent = 'Comparison · ' + prediction.comparison
        focus.append(comparison)
      }
      if (turn?.focus?.length) {
        heading(focus, 'Recalled at ' + clock(turn.opened ?? turn.tick))
        for (const entry of turn.focus) {
          if (entry.kind === 'sight') {
            line(
              entry.tick,
              entry.cue
                ? (entry.picture ? 'Looked back after seeing ' : 'Reminded by ') + entry.cue
                : entry.picture
                  ? 'Inspected an earlier, similar view'
                  : 'Reminded of a similar view',
              focus,
            )
            if (entry.picture) {
              const old = document.createElement('img')
              old.alt = 'Earlier first-person view from ' + clock(entry.tick)
              old.src = entry.picture
              focus.append(old)
            }
          } else if (entry.kind === 'output') {
            line(entry.tick, 'I said · ' + entry.words, focus)
          } else if (entry.kind === 'hearing') {
            line(
              entry.tick,
              (entry.reason === 'adjacent'
                ? 'Heard soon afterward · '
                : entry.reason === 'view'
                  ? 'Words recalled with the view · '
                  : 'Earlier words · ') +
                (entry.speaker ?? 'A voice') +
                ' · ' +
                entry.words,
              focus,
            )
            for (const part of entry.continuation ?? [])
              line(part.tick, 'Same stretch of sound · ' + part.words, focus)
          } else if (entry.kind === 'belief') {
            line(entry.tick, 'Impression · ' + beliefLine(entry), focus)
          } else {
            const source = entry.origin
            const origin =
              source &&
              [source.speaker || source.kind, source.tick != null ? clock(source.tick) : '']
                .join(' ')
                .trim()
            line(
              entry.tick,
              [
                entry.state,
                entry.aim,
                entry.text,
                origin,
                entry.reason === 'voice' && 'Reminded by a voice',
              ]
                .filter(Boolean)
                .join(' · '),
              focus,
            )
          }
        }
      }
      const dialogue = turn?.dialogue?.filter((d) => d.words)
      if (dialogue?.length) {
        heading(focus, 'Recently heard')
        for (const d of dialogue) line(d.tick, describe(d), focus)
      }
      $('#earlier').textContent = 'Personal notes'
      notes.replaceChildren()
      const revised = new Set(turns.map((t) => t.belief?.revises).filter(Boolean))
      for (const t of turns.slice().reverse()) {
        if (t.belief)
          line(
            t.tick,
            (revised.has(t.belief.ref) ? 'Earlier impression' : 'Impression') +
              ' · ' +
              beliefLine(t.belief),
          )
        for (const n of t.notes ?? [])
          line(t.tick, [n.state, n.aim, n.text].filter(Boolean).join(' · '))
      }
      if (!notes.childElementCount) notes.textContent = 'No entries yet.'
    } else {
      focus.replaceChildren()
      eye.hidden = first
      if (!first) eye.src = personalCamera().read(state, body, now + 1)!.png
      $('#exposure').textContent = 'Current view · ' + clock(now)
      $('#current').textContent = 'Activity'
      const mind = rounds!.minds[seat]
      $('#activity').textContent =
        body.paused?.reason === 'company'
          ? 'Keeping pace with a walker'
          : mind.response.active
            ? 'Listening nearby'
            : mind.greeting.active
              ? body.paused?.reason === 'greeting'
                ? 'Pausing to greet'
                : 'Looking up in passing'
              : mind.choice &&
                  mind.destination === mind.choice.place &&
                  body.active?.command.action === 'walk'
                ? route(mind.choice.reason, mind.choice.place)
                : mind.activity || 'At rest'
      rememberMotion(mind.silent.recent(now))
      rememberFacing(mind.greeting.facing.recent(now))
      const cue = mind.encounters.recent(now)
      if (cue) {
        heading(focus, 'Resemblance')
        line(
          cue.earlier,
          cue.voice
            ? 'Similar colours when I heard a familiar voice'
            : 'Similar colours during a greeting',
          focus,
        )
      }
      const result = mind.repeat?.result
      if (result) {
        heading(focus, 'Demonstration')
        line(result.tick, result.text, focus)
      }
      const stay = mind.visits.staying(now, body)
      if (stay) {
        heading(focus, 'Local plan')
        line(now, stay.place + ' · about ' + Math.ceil(stay.ticks / hz) + 's left', focus)
      }
      rememberStops(mind.visits.recent(now))
      $('#earlier').textContent = 'Overheard'
      notes.replaceChildren()
      for (const h of mind.heard.slice().reverse()) line(h.tick, describe(h))
      if (!notes.childElementCount) notes.textContent = 'No words heard yet.'
    }
  }
  $('#setup').onclick = () => {
    practice?.dropKeys()
    receipts(replay?.tape)
    edit(seat)
    editor.showModal()
  }
  $('#inspect').onclick = $('#close').onclick = inspect
  $('#hide').onclick = $('#restore').onclick = hide
  $('#play').onclick = toggle
  const restart = () => {
    const resume = automatic,
      watching = first,
      selected = seat
    load(replay?.tape, preview)
    if (watching) {
      choose(selected, false)
      firstPerson(true)
    } else if (rounds?.minds[selected]?.repeat && !resume) choose(selected)
    else if (automatic !== resume) {
      if (resume) setAuto(true)
      else shot('gallery', true)
    }
  }
  $('#restart').onclick = restart
  $('#first').onclick = () => {
    if (first) shot('figure', true)
    else firstPerson(true)
  }
  $('#auto').onclick = () => {
    if (automatic) shot('figure')
    else setAuto(true)
  }
  $('#guide').onclick = () => {
    if (practice?.seat === undefined) guide(true)
    else shot('figure', true)
  }
  $('#saveLocal').onclick = () => {
    if (!practice) return
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(practice.log.export(residents, preview?.setting))], {
        type: 'application/json',
      }),
    )
    link.download = 'day.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }
  function localPreview(asRole: boolean, teach = false) {
    const count = $<HTMLInputElement>('#count')
    if (receiving || !count.reportValidity()) return
    try {
      const role = $<HTMLSelectElement>('#which').selectedIndex
      const config = configuration()
      if (asRole && role >= config.residents.length)
        throw Error('Choose a role included in the resident count.')
      load(undefined, config)
      editor.close()
      if (asRole) {
        choose(role, false)
        guide(true)
        if (teach && practice?.demonstrate()) {
          control.teaching()
          $('#mode').textContent = 'Demonstrating · No calls'
          $('#hint').textContent =
            'WASD step · Q/E turn · X end movement · G discard · Finish each move before the next'
        }
      } else {
        const index = config.residents.findIndex((p) => p.lesson)
        if (index >= 0) choose(config.residents[role]?.lesson ? role : index)
      }
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not preview this setup.')
    }
  }
  $('#preview').onclick = () => localPreview(false)
  $('#asRole').onclick = () => localPreview(true)
  $('#demonstrate').onclick = () => localPreview(true, true)
  $('#redoLesson').onclick = () => {
    if (!practice?.example || !preview) return
    edit(seat)
    localPreview(true, true)
  }
  $('#tryLesson').onclick = () => {
    if (receiving || !practice?.example || !practice.canTry || !preview) return
    const role = seat
    try {
      const next = rememberLesson(role, practice.example.steps, preview)
      load(undefined, next)
      choose(role)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not keep the example.')
    }
  }
  $('#local').onclick = () => load()
  $('#continue').onclick = () => {
    if (!replay || receiving || $('#continue').hidden) return
    const selection = { tick: state.tick, seat }
    const episode = replay.tape
    try {
      const start = localStart(episode.cast, episode.setting, state)
      load(undefined, start)
      origin = selection
      choose(selection.seat, false)
      guide(true, true)
    } catch (e) {
      alert(e instanceof Error ? e.message : 'Could not continue this recording locally.')
    }
  }
  $('#record').onclick = () => {
    const back = origin
    load(tape)
    if (back) {
      pause(true)
      jump(back.tick)
      choose(back.seat)
    }
  }
  $('#speed').onclick = () => {
    sound.flush()
    speed = speed === 2 ? 0.5 : speed * 2
    $('#speed').textContent = speed + '×'
  }
  shots.forEach((b) => (b.onclick = () => shot(b.dataset.shot as Shot)))
  seek.oninput = () => {
    pause(true)
    jump(+seek.value)
  }
  const archive = library((next, url) => {
    if (receiving) return
    load(next)
    tape = next
    use(next.cast, next.setting)
    const download = $('#download')
    download.hidden = !url
    if (url) download.onclick = () => location.assign(url)
  })
  window.addEventListener('keydown', (e) => {
    if (editor.open || archive.open || e.metaKey || e.altKey || e.ctrlKey || e.repeat) return
    if (e.target instanceof HTMLInputElement && e.target.closest('#practice')) {
      if (e.key === 'Escape') {
        e.target.blur()
        if (e.target.id === 'say') $('#speak').click()
      }
      return
    }
    if (e.target instanceof HTMLSelectElement) return
    if (control.key(e.key, e.shiftKey)) {
      e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      if (!journal.hidden) closeLog()
      else if (!panel.hidden) inspect()
      else if (first) shot('figure', true)
      return
    }
    if (e.target === filter) return
    if (e.code === 'Space') {
      e.preventDefault()
      toggle()
    } else if (e.key === 'g' && !receiving) $(practice ? '#guide' : '#continue').click()
    else if (e.key === 'm' && !monitor.hidden) monitor.click()
    else if (e.key === 'h') hide()
    else if (e.key === 'f' || e.key === '5') $('#first').click()
    else if (e.key === 'i' && practice?.seat === undefined) inspect()
    else if (e.key === 'l' && replay) $('#log').click()
    else if (e.key === 'a') $('#auto').click()
    else if (e.key === 'r' && !receiving && practice?.seat === undefined) restart()
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      choose((seat + (e.key === 'ArrowRight' ? 1 : -1) + residents.length) % residents.length)
    else if (['1', '2', '3', '4'].includes(e.key)) shots[+e.key - 1].click()
  })
  lens.onTap = (x, y) => {
    const id = viewer.pick(x, y)
    if (!id) return
    const i = state.people.findIndex((p) => p.id === id)
    if (i >= 0) choose(i)
  }
  lens.onManual = () => {
    trackFace = false
    if (automatic) {
      setAuto(false)
      pressed($('[data-shot=figure]'), true)
    }
    viewer.refresh()
  }
  function frame(ms: number) {
    const dt = Math.max(0, Math.min(0.1, (ms - last) / 1000))
    last = ms
    if (!paused && !editor.open && !archive.open) {
      acc += dt * speed * 60
      const n = Math.floor(acc)
      acc -= n
      if (replay) {
        const from = state.tick
        const target = Math.min(from + n, replay.end)
        state = sound.on
          ? replay.playTo(target, (s, events) =>
              sound.sample(s, seat, events, s.tick - from - 1, speed),
            )
          : replay.at(target)
        if (!receiving && state.tick === replay.end) pause(true)
      } else
        for (let i = 0; i < n; i++) {
          practice!.step()
          listening.observe(state, rounds!.world.events)
          if (sound.on) sound.sample(state, seat, rounds!.world.events, i, speed)
        }
    }
    if (automatic) dispatch()
    if (trackFace) {
      const p = state.people[seat]
      lens.track(p.yaw + p.gaze.yaw * 0.76 - 0.48)
    }
    if (first) {
      if (redraw || lastView !== state.tick) {
        const pixels = Math.min(innerWidth, innerHeight * 1.6) * devicePixelRatio
        personalCamera().present(
          state,
          state.people[seat],
          pixels > 1440 ? 4 : pixels > 920 ? 3 : 2,
        )
        lastView = state.tick
      }
    } else viewer.draw(state, seat, dt, redraw)
    redraw = false
    $('#clock').textContent = clock(state.tick)
    if (replay) seek.value = String(state.tick)
    control.refresh()
    if (preview && rounds && practice?.seat === undefined && !first) {
      const current = rounds.minds[seat].repeat
      const text =
        current && (!current.result || state.tick - current.result.tick < 5 * hz)
          ? 'Demonstration · ' + current.activity
          : spectatorHint
      const hint = $('#hint')
      if (hint.textContent !== text) hint.textContent = text
    }
    messages()
    info()
    requestAnimationFrame(frame)
  }
  load(tape)
  $('#loading').hidden = true
  $('main').hidden = false
  requestAnimationFrame(frame)
}
start().catch((e) => {
  $('#loading').textContent = 'Could not open the gallery. ' + e.message
  console.error(e)
})
