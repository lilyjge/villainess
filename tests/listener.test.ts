import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Listener } from '../src/day/listener.ts'
import type { Tape } from '../src/day/tape.ts'
import { World } from '../src/world/world.ts'

const cast = ['Reader', 'Worker'].map((role) => ({
  role,
  identity: role,
  goal: 'Listen',
  familiar: [] as number[],
}))
const speech = { text: 'East. West. North.', volume: 'normal' as const }
function fixture(pacedSpeech = true, known = false) {
  const w = new World({
    floor: { left: -3, right: 3, near: 3, far: -3 },
    items: [],
    tables: [],
    cases: [],
    people: [
      { id: 'one', x: 0, z: -0.79, yaw: 0, voice: 'deeper' },
      { id: 'two', x: 0, z: 0.79, yaw: Math.PI, voice: 'softer' },
    ],
    panels: [{ x: 0, y: 0, z: 0, height: 2.6, depth: 0.04, width: 5, loss: 55, open: true }],
    pacedSpeech,
  })
  assert(w.say('one', speech))
  const tape: Tape = {
    version: 1,
    cast: known ? cast.map((c) => ({ ...c, familiar: [0] })) : cast,
    turns: [{ tick: 0, seat: 0, speech, result: { status: 'finished', spoken: true } }],
    frames: [structuredClone(w.state)],
    usage: { attempts: 0, images: 0, tokens: 0, retries: 0, model: 'recorded', unreported: 0 },
  }
  const reader = new Listener(tape.cast, w.state, tape)
  const local = new Listener(tape.cast, w.state)
  const step = (through: number, open: boolean) => {
    w.state.panels[0].open = open
    tape.frames[tape.frames.length - 1] = structuredClone(w.state)
    while (w.state.tick < through) {
      w.step()
      local.observe(w.state, w.events)
    }
    tape.frames.push(structuredClone(w.state))
  }
  return { w, reader, local, step, tape }
}

test('private captions have no future words or hidden speaker names and follow partial transmission both ways', () => {
  const { w, reader, local, step, tape } = fixture()
  const [first, second, third] = w.body('one').utterance!.parts.map((x) => x.tick)
  const actual = (tick: number) => reader.at(tick, 1)
  assert.deepEqual(actual(first), [])
  step(first + 2, true)
  assert.deepEqual(actual(first - 1), [])
  assert.deepEqual(actual(first), [{ label: 'Ahead', text: 'East.' }])
  assert.deepEqual(local.at(first + 2, 1), actual(first + 2))
  step(second + 3, false)
  assert.deepEqual(actual(second), actual(first))
  step(third + 1, true)
  const original = structuredClone(tape)
  assert.deepEqual(actual(third), local.at(third, 1))
  assert.equal(actual(third)[0].text.replace(/\s+/g, ' '), 'East. … North.')
  assert.deepEqual(reader.at(third, 0), [{ label: 'Self', text: speech.text }])
  assert.deepEqual(actual(first), [{ label: 'Ahead', text: 'East.' }])
  assert.deepEqual(actual(0), [])
  assert.deepEqual(tape, original)
})

test('unheard words, withheld speech, recognised voices and legacy onsets stay distinct', () => {
  const { reader, step } = fixture(true, true)
  step(145, true)
  assert.equal(reader.at(140, 1)[0].label, 'Reader')
  const silent = fixture()
  silent.step(140, false)
  assert.deepEqual(silent.reader.at(140, 1), [])
  assert.deepEqual(silent.local.at(140, 1), [])
  const old = fixture(false)
  old.step(210, true)
  assert.deepEqual(old.reader.at(0, 1), [])
  assert.deepEqual(old.reader.at(1, 1), [{ label: 'Ahead', text: speech.text }])
  old.tape.turns[0].result.spoken = false
  assert.deepEqual(old.reader.at(1, 1), [])
})
