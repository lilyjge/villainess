// Counterfactual audit of legacy whole-line recordings only. Keep the
// original positions, onset, mouth duration and vocal level. Check how
// often two moving voices would clear the same listener's word threshold.
import { readFileSync } from 'node:fs'
import { Replay } from '../src/day/tape.ts'
import { hear } from '../src/world/acoustics.ts'
import { torso } from '../src/world/posture.ts'
import { hz } from '../src/world/types.ts'
for (const file of process.argv.slice(2)) {
  const tape = JSON.parse(readFileSync(file + '/day.json', 'utf8'))
  if (tape.frames[0].pacedSpeech) throw Error('Expected an early whole-line recording')
  const play = new Replay(tape)
  const spoken = tape.turns.filter((t) => t.speech && t.result.spoken)
  const selected = new Map()
  const intervals = spoken.map((t) => ({
    t,
    end: tape.frames.find((s) => s.tick === t.tick).people[t.seat].speechUntil,
  }))
  let active = 0,
    mixed = 0
  const overlap = new Set()
  for (let tick = 0; tick <= play.end; tick++) {
    const s = play.at(tick)
    for (const { t } of intervals) if (t.tick === tick) selected.set(t.seat, t)
    const voices = [...selected.values()].filter((t) => s.people[t.seat].speechUntil > tick)
    for (const p of s.people) {
      const audible = voices.filter((t) => {
        const speaker = s.people[t.seat]
        return hear(s, p, {
          kind: 'voice',
          actor: speaker.id,
          voice: t.speech,
          tick,
          at: torso(speaker, 1.53),
        })?.words
      })
      if (audible.length) active++
      if (audible.length >= 2) {
        mixed++
        audible.forEach((t) => overlap.add(t))
      }
    }
  }
  const simultaneous = intervals.filter(({ t, end }) =>
    intervals.some(
      ({ t: other, end: until }) => other.seat !== t.seat && t.tick < until && end > other.tick,
    ),
  )
  console.log(file, {
    lines: spoken.length,
    overlapping: simultaneous.length,
    coaudible: overlap.size,
    listenerSeconds: active / hz,
    mixedSeconds: mixed / hz,
  })
}
