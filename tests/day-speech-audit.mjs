// Feed the recorded lines through today's ears at the original moving
// poses, keeping every other action fixed. Pipe the private result directly
// to tests.speech_audit. No writing, model requests or behavioural claims.
import { readFileSync } from 'node:fs'
import { Replay } from '../src/day/tape.ts'
import { entries } from '../src/day/journal.ts'
import { articulate, hear, listenTogether } from '../src/world/acoustics.ts'
import { torso } from '../src/world/posture.ts'
import { Listening } from '../src/perception/listening.ts'

const [file] = process.argv.slice(2)
const replay = new Replay(JSON.parse(readFileSync(file, 'utf8')))
const { tape } = replay
if (tape.frames[0].pacedSpeech) throw Error('Expected an earlier session with instantaneous speech')
const script = entries(tape).filter((e) => e.kind !== 'contact')
const heads = tape.frames[0].people
const listeners = heads.map((p, i) => ({
  ear: new Listening(),
  heard: [],
  own: [],
  aliases: new Map(
    heads
      .map((body, j) => [body.voice, tape.cast[j].role])
      .filter((_, j) => !tape.cast[i].familiar || tape.cast[i].familiar.includes(j)),
  ),
}))
const mouths = heads.map(() => ({}))
const truth = []
let line = 0
let dropped = 0
let cut = 0
for (let t = replay.start; t <= replay.end; t++) {
  const s = replay.at(t)
  const people = s.people.map((p, i) => ({ ...p, ...mouths[i] }))
  const state = { ...s, people, pacedSpeech: true, competingSpeech: true, voiceMemory: 'phrases' }
  const masks = listenTogether(state)
  const heard = people.map(() => [])
  for (const [j, p] of people.entries()) {
    mouths[j].ear = p.ear
    const u = p.utterance
    if (!u || u.parts[0].tick !== t) continue
    const { text } = u.parts.shift()
    const e = {
      kind: 'word',
      tick: t,
      actor: p.id,
      at: torso(p, 1.53),
      voice: { text, volume: u.volume },
      maskedFor: masks.get(p.id),
    }
    for (const [k, listener] of listeners.entries()) {
      if (j === k) continue
      const cue = hear(state, people[k], e, listener.aliases)
      const row = mouths[j].receipts[k]
      if (cue) listener.ear.receive(p.id, cue, heard[k])
      row.pieces.push([t, cue?.words ?? '', !!cue?.masked])
    }
    if (!u.parts.length) delete mouths[j].utterance
  }
  for (const [k, listener] of listeners.entries()) {
    listener.ear.advance(state, heard[k])
    listener.heard.push(...heard[k].filter((e) => e.words))
  }
  while (script[line]?.tick === t) {
    const { seat, kind, words } = script[line++]
    if (mouths[seat].utterance) {
      dropped++
      continue
    }
    const u = articulate({ volume: kind, text: words }, t)
    const end = u.parts.at(-1).tick
    if (end > replay.end) cut++
    const receipts = heads.map((_, k) =>
      k === seat ? null : { tick: t, end, seat, listener: k, pieces: [], words },
    )
    truth.push(...receipts.filter(Boolean))
    mouths[seat].receipts = receipts
    mouths[seat].utterance = u
    listeners[seat].own.push(t)
  }
}
process.stdout.write(
  JSON.stringify({
    lines: line,
    dropped,
    cut,
    end: replay.end,
    truth,
    listeners: listeners.map(({ heard, own }) => ({ heard, own })),
  }),
)
