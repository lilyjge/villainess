import { World } from '../world/world.ts'
import type { Tape } from './tape.ts'

export type Line = {
  tick: number
  preparedAt?: number
  seat: number
  words: string
  kind: 'normal' | 'whisper' | 'call' | 'contact'
}

// The spectator can revisit a remark or the physical instant of an exchange.
// Speech is never proof of a transfer. Re-run only the short intervals
// whose endpoints differ, from cloned states, to locate the exact tick.
export function entries(tape: Tape) {
  const list: Line[] = []
  const { frames, turns } = tape
  for (const t of turns) {
    if (t.speech && t.result.status === 'finished' && t.result.spoken !== false)
      list.push({
        tick: t.result.spokeAt ?? t.tick,
        ...(t.result.spokeAt !== undefined ? { preparedAt: t.tick } : {}),
        seat: t.seat,
        words: t.speech.text,
        kind: t.speech.volume,
      })
  }
  for (let i = 1; i < frames.length; i++) {
    const a = frames[i - 1],
      b = frames[i]
    if (
      !a.panels.some((panel, j) => {
        const end = b.panels[j]
        return panel.x !== end.x || panel.z !== end.z || panel.open !== end.open
      }) &&
      !a.items.some(
        (item, j) =>
          JSON.stringify(item.location) !== JSON.stringify(b.items[j].location) ||
          item.marks?.length !== b.items[j].marks?.length,
      )
    )
      continue
    const segment = new World({ state: a, events: [] })
    segment.advance(b.tick - a.tick)
    for (const e of segment.events) {
      // A partial slide remains visible in the recording. Only the end
      // stop counts as a completed opening or closure in the journal.
      if (e.kind === 'door') {
        list.push({
          seat: a.people.findIndex((p) => p.id === e.actor),
          tick: e.tick,
          kind: 'contact',
          words: e.open ? 'Opened screen' : 'Closed screen',
        })
        continue
      }
      if (e.kind === 'impact' && e.actor) {
        const seat = a.people.findIndex((p) => p.id === e.actor)
        const item = a.items.find((i) => i.id === e.item)!
        list.push({ seat, tick: e.tick, kind: 'contact', words: 'Struck · ' + item.label })
        continue
      }
      if (e.kind !== 'transfer' && !((e.kind === 'shift' || e.kind === 'mark') && e.first)) continue
      const item = a.items.find((p) => p.id === e.item)!
      const seat = a.people.findIndex((p) => p.id === e.actor)
      if (e.kind === 'transfer' && e.via) {
        const root = a.items.find((i) => i.id === e.via)!
        list.push({
          seat,
          tick: e.tick,
          kind: 'contact',
          words:
            item.label + (e.release === 'slip' ? ' · slipped on ' : ' · moved with ') + root.label,
        })
        continue
      }
      const verb =
        e.kind === 'mark'
          ? 'Wrote'
          : e.kind === 'shift'
            ? 'Slid'
            : 'at' in e.to
              ? e.release === 'drop'
                ? 'Let go of'
                : e.release === 'toss'
                  ? 'Threw'
                  : 'Set down'
              : 'at' in e.from
                ? 'Picked up'
                : e.from.owner === e.to.owner
                  ? 'Moved to ' + e.to.hand + ' hand'
                  : 'Received'
      list.push({ seat, tick: e.tick, kind: 'contact', words: verb + ' · ' + item.label })
    }
  }
  return list.sort(
    (a, b) =>
      a.tick - b.tick ||
      (a.preparedAt !== undefined && b.preparedAt !== undefined ? a.seat - b.seat : 0),
  )
}

export function speakingTime(text: string) {
  // Keep short lines legible, including Chinese utterances with few characters.
  let ticks = 0
  for (const c of text) ticks += /\p{Script=Han}/u.test(c) ? 11 : 4
  return Math.min(540, Math.max(180, ticks))
}
