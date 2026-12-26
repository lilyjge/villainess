// Check the spectator reconstruction against the separately saved ears.
// Only compare the units whose speaker is identifiable via the simulation,
// never correlate a listener's plans or response with what got through.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { audience } from '../src/day/audience.ts'
import { entries } from '../src/day/journal.ts'
import { readTape } from '../src/day/tape.ts'
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
for (const dir of process.argv.slice(2)) {
  const tape = readTape(json(dir + '/day.json'))
  const { signals } = json(dir + '/archives/day.json')
  const received = tape.cast.map(() => ({ words: [], masked: 0, voices: 0 }))
  const tally = {}
  for (const line of entries(tape)) {
    if (line.kind === 'contact') continue
    const results = audience(tape, line)
    assert.equal(results.length, tape.cast.length - 1)
    for (const row of results) {
      assert.notEqual(row.seat, line.seat)
      if (row.sound === 'words') assert.equal(row.text, line.words.trim())
      if (row.sound !== 'none') received[row.seat].voices++
      if (row.text) received[row.seat].words.push(row.text)
      received[row.seat].masked += row.blocked
      tally[row.sound] = (tally[row.sound] ?? 0) + 1
    }
  }
  // Phrases may have joined across word boundaries. Compare actual letters
  // and counts per person, independent of timing of the phrase buffer.
  const letters = (words) => Array.from(words.join('').replace(/[\s…]/gu, '')).sort().join('')
  for (const [i, heard] of received.entries()) {
    const voice = signals
      .filter((e) => e.seat === i && e.observed.sound === 'voice')
      .map((e) => e.observed)
    assert.equal(letters(heard.words), letters(voice.flatMap((e) => (e.words ? [e.words] : []))))
    if (!tape.frames[0].pacedSpeech) {
      assert.equal(heard.voices, voice.length)
      assert.deepEqual(
        heard.words,
        voice.flatMap((e) => (e.words ? [e.words.trim()] : [])),
      )
    }
    assert.equal(heard.masked, voice.filter((e) => e.masked).length)
  }
  console.log(dir, tally)
}
