import { forecast, imageCheck, decision } from './usage.ts'
import { routineCount, type Draft } from './setup.ts'
import type { State } from '../world/types.ts'
import { vocalOnsets, type Tape, type Turn } from './tape.ts'

type Change = {
  id: string
  events: { frame: State; turn: Turn | null }[]
  spec: Draft & { mode: string; limit: number }
  status: string
  message: string
  total: number
  usage: Tape['usage']
}
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const number = (id: string) => el<HTMLInputElement>(id).valueAsNumber

// A live page is a passive observer of a separate offscreen worker.
// Neither pausing playback nor closing this page changes the host clock.
export function connect(
  configuration: () => Draft,
  update: (tape: Tape | undefined, busy: boolean, label: string, restore?: boolean) => void,
) {
  let id = '',
    after = 0,
    stream: Tape | undefined,
    busy = false,
    launched = ''
  const stop = el<HTMLButtonElement>('stop'),
    live = el<HTMLButtonElement>('begin'),
    dry = el<HTMLButtonElement>('rehearse')
  const dialog = el<HTMLDialogElement>('settings')
  const estimate = el('estimate')
  el('hostControls').hidden = false
  el('cli').hidden = true
  const compact = el<HTMLInputElement>('compact')
  const target = el<HTMLInputElement>('target')

  function preview() {
    const people = number('count'),
      seconds = number('seconds'),
      gap = number('interval'),
      cap = number('limit')
    const local = routineCount()
    const { turns, calls, storage, lowK, highK, openingK, limited } = forecast(
      people,
      seconds,
      gap,
      cap,
      local,
    )
    live.disabled = busy || people === local
    if (local > 0 && people === local) {
      estimate.textContent =
        'All residents use local routines. Choose Record rehearsal for zero subscription calls. Allow about ' +
        storage +
        ' MB on disk while recording.'
      return
    }
    const requested = target.valueAsNumber
    const roles = people - local
    const group = local
      ? roles +
        ' model ' +
        (roles === 1 ? 'role' : 'roles') +
        ' and ' +
        local +
        ' local ' +
        (local === 1 ? 'routine' : 'routines')
      : people + ' ' + (people === 1 ? 'resident' : 'residents')
    estimate.textContent = [people, seconds, gap, cap].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
      ? 'Up to ' +
        turns +
        ' decisions across ' +
        group +
        (requested >= 10 ? '. Estimate before the target · ' : '. Subscription estimate · ') +
        calls +
        ' calls, ' +
        lowK +
        '–' +
        highK +
        'k tokens and ' +
        storage +
        (compact.checked
          ? ' MB while recording. Keeps decision images and private text. Rebuilding full histories needs the same code and renderer.'
          : ' MB of local storage.') +
        ' Token use can fall outside this estimate.' +
        (limited ? ' The cap allows fewer calls than the potential decisions.' : '') +
        (requested >= 10 && requested < openingK
          ? ` Some residents could miss their first turn. Allow about ${openingK}k for simultaneous openings.`
          : '') +
        (requested >= 10
          ? ` Each request reserves ${decision.high.toLocaleString('en-US')} tokens, or ${imageCheck.high} for an image check. Usage reports replace estimates. A response can exceed the target. Rehearsals simulate this at no cost.`
          : '')
      : 'Use positive whole numbers.'
  }
  el('launch').oninput = preview
  preview()
  function lock(on: boolean) {
    busy = on
    stop.hidden = !on
    dry.disabled = on
    live.disabled = on || routineCount() === number('count')
  }
  async function post(path: string, data: object) {
    const r = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    })
    if (!r.ok)
      throw Error(
        r.status === 409 ? 'A session is already running.' : 'Check your roles, goals and limits.',
      )
    return r.json()
  }
  async function poll() {
    try {
      const response = await fetch('progress?after=' + after)
      if (!response.ok) throw Error()
      const change: Change = await response.json()
      if (change.status === 'idle') return
      if (id !== change.id) {
        id = change.id
        stop.disabled = false
        if (after > 0) {
          stream = undefined
          after = 0
          return void setTimeout(poll, 10)
        }
      }
      if (!stream && change.events.length)
        stream = {
          version: 1,
          cast: change.spec.residents,
          title: change.spec.setting?.title,
          setting: change.spec.setting,
          frames: [],
          turns: [],
          usage: change.usage,
        }
      if (stream) {
        for (const { frame, turn } of change.events) {
          if (stream.frames.at(-1)?.tick === frame.tick) stream.frames.pop()
          stream.frames.push(frame)
          vocalOnsets(stream.turns, frame)
          if (turn) stream.turns.push(turn)
          after++
        }
        stream.usage = change.usage
      }
      const done = ['finished', 'stopped', 'error'].includes(change.status) && after >= change.total
      lock(!done)
      el('download').hidden = !done || change.status !== 'finished'
      el('download').onclick = () => location.assign('recording?id=' + encodeURIComponent(id))
      const model = change.spec.mode === 'subscription'
      const status = done
        ? change.message
        : stop.disabled
          ? 'Stopping'
          : change.status === 'starting'
            ? 'Starting'
            : model
              ? 'Live'
              : 'Rehearsing'
      const cost = model
        ? (change.usage.attempts ?? 0) +
          ' / ' +
          change.spec.limit +
          ' calls · ' +
          (change.usage.tokens ?? 0).toLocaleString() +
          ' reported tokens' +
          (change.usage.targetTokens
            ? ' · ' +
              (change.usage.reservedTokens ?? 0).toLocaleString() +
              ' reserved · ' +
              change.usage.targetTokens.toLocaleString() +
              ' target'
            : '')
        : 'No calls'
      // Keep the full editable cast when only a subset joined this run.
      update(stream, !done, status + ' · ' + cost, launched !== change.id)
      if (!done) setTimeout(poll, 350)
    } catch {
      update(stream, busy, 'Connection interrupted · Check launcher')
      if (busy) setTimeout(poll, 2000)
    }
  }
  async function launch(mode: 'subscription' | 'rehearsal') {
    if (busy || !dialog.querySelector('form')!.reportValidity()) return
    lock(true)
    try {
      const draft = configuration()
      const session = await post('start', {
        mode,
        seconds: number('seconds'),
        interval: number('interval'),
        limit: number('limit'),
        ...(target.value ? { targetTokens: target.valueAsNumber * 1000 } : {}),
        compact: compact.checked,
        ...draft,
        // Local lines and demonstrations stay in the viewer.
        residents: draft.residents.map(({ localSpeech, lesson, ...person }) => person),
      })
      launched = id = session.id
      after = 0
      stream = undefined
      stop.disabled = false
      el('download').hidden = true
      dialog.close()
      update(undefined, true, 'Starting…')
      void poll()
    } catch (e) {
      lock(false)
      alert(e instanceof Error ? e.message : 'Could not start.')
      void poll()
    }
  }
  stop.onclick = async () => {
    try {
      await post('stop', { id })
      stop.disabled = true
    } catch {
      alert('Could not stop calls. Check the launcher terminal.')
    }
  }
  live.onclick = () => launch('subscription')
  dry.onclick = () => launch('rehearsal')
  void poll()
}
