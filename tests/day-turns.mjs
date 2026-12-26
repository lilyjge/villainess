// Use the original command boundaries and the spectator stream separately.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Replay, vocalOnsets } from '../src/day/tape.ts'
import { Listener } from '../src/day/listener.ts'
import { articulate } from '../src/world/acoustics.ts'
import { entries } from '../src/day/journal.ts'
import { audience } from '../src/day/audience.ts'

const [tape, stream] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file)))
const replay = new Replay(tape)
const turns = []
const frames = []
for (const { frame, turn } of stream) {
  if (frames.at(-1)?.tick === frame.tick) frames.pop()
  frames.push(frame)
  vocalOnsets(turns, frame)
  if (turn) turns.push(turn)
  if (frame.people[0].prepared) assert.equal(turns.find((t) => t.seat === 0)?.result.spoken, false)
}
assert.deepEqual(turns, tape.turns)
assert.deepEqual(frames, tape.frames)
const first = tape.turns.find((t) => t.seat === 0)
const line = entries(tape).find((l) => l.seat === 0)
const when = first.result.spokeAt ?? first.tick
assert.equal(line.tick, when)
assert.equal(line.preparedAt, first.result.prepared ? first.tick : undefined)
const eye = new Listener(tape.cast, frames[0], tape)
const firstWord = articulate(first.speech, when).parts[0].tick
const reply = (tick) => eye.at(tick, 1).filter((row) => row.label !== 'Self')
assert.deepEqual(reply(firstWord - 1), [])
if (first.result.prepared) {
  assert.ok(replay.at(when - 1).people[0].prepared)
  assert.notEqual(replay.at(when - 1).people[0].yaw, replay.at(first.tick).people[0].yaw)
  assert.equal(audience(tape, line)[0].text, first.speech.text)
  assert.equal(reply(firstWord).length, 1)
  assert.equal(reply(firstWord)[0].text, 'I')
  const bad = structuredClone(tape)
  bad.turns.find((t) => t.seat === 0).result.spokeAt = first.tick - 1
  assert.throws(() => new Replay(bad))
} else assert.deepEqual(reply(firstWord + 50), [])
for (const tick of [when + 5, when - 1, when, first.tick - 1, when]) {
  const p = replay.at(tick).people[0]
  assert.equal(p.speechFrom, tick < when ? undefined : when)
}
console.log('Physical and streamed onset', when, 'first audible unit', firstWord)
