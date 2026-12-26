import type { State } from '../world/types.ts'
import { profiles, type Tape, type Turn } from './tape.ts'

type Change = {
  id: string
  events: { frame: State; turn: Turn | null }[]
  spec: { mode: string; limit: number; residents: Tape['cast'] }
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
  cast: () => Tape['cast'],
  update: (tape: Tape | undefined, busy: boolean, label: string) => void,
) {
  let id = '',
    after = 0,
    stream: Tape | undefined,
    busy = false
  const stop = el<HTMLButtonElement>('stop'),
    live = el<HTMLButtonElement>('begin'),
    dry = el<HTMLButtonElement>('rehearse')
  const dialog = el<HTMLDialogElement>('settings')
  const estimate = el('estimate')
  el('launch').hidden = false
  el('cli').hidden = true

  function preview() {
    const people = number('count'),
      seconds = number('seconds'),
      gap = number('interval'),
      cap = number('limit')
    const turns = people * Math.ceil(seconds / gap)
    // From the observed five-person runs. Probe and read retries remain
    // subject to the cap. This is neither a price nor a quota guarantee.
    const calls = Math.min(cap, Math.ceil(turns * 1.15) + 2)
    const storage = Math.ceil((people * seconds * 1.3) / 10) * 10
    const thousand = Math.round(calls * 3.4)
    estimate.textContent = [people, seconds, gap, cap].every(
      (n) => Number.isSafeInteger(n) && n > 0,
    )
      ? 'Up to ' +
        turns +
        ' decisions across ' +
        people +
        ' residents. A similar run could use about ' +
        calls +
        ' calls, ' +
        thousand +
        'k tokens and ' +
        storage +
        ' MB of local storage. Actual use varies.'
      : 'Use positive whole numbers.'
  }
  el('launch').oninput = preview
  preview()
  function lock(on: boolean) {
    busy = on
    stop.hidden = !on
    live.disabled = dry.disabled = on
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
          frames: [],
          turns: [],
          usage: change.usage,
        }
      if (stream) {
        for (const { frame, turn } of change.events) {
          if (stream.frames.at(-1)?.tick === frame.tick) stream.frames.pop()
          stream.frames.push(frame)
          if (turn) stream.turns.push(turn)
          after++
        }
        stream.usage = change.usage
      }
      const done = ['finished', 'stopped', 'error'].includes(change.status) && after >= change.total
      lock(!done)
      el('download').hidden = !done || change.status !== 'finished'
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
        ? (change.usage.attempts ?? 0) + ' / ' + change.spec.limit + ' calls'
        : 'No calls'
      update(stream, !done, status + ' · ' + cost)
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
      const residents = profiles(cast().slice(0, number('count')))
      const session = await post('start', {
        mode,
        seconds: number('seconds'),
        interval: number('interval'),
        limit: number('limit'),
        residents,
      })
      id = session.id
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
  el('download').onclick = () => location.assign('recording?id=' + encodeURIComponent(id))
  live.onclick = () => launch('subscription')
  dry.onclick = () => launch('rehearsal')
  void poll()
}
