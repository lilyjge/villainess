import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { audience } from '../src/day/audience.ts'
import { entries } from '../src/day/journal.ts'
import type { Tape } from '../src/day/tape.ts'

test('the spectator can follow only the audible pieces as a barrier moves', () => {
  const w = new World({
    floor: { left: -3, right: 3, near: 3, far: -3 },
    items: [],
    tables: [],
    cases: [],
    people: [
      { id: 'one', x: 0, z: -1, yaw: 0 },
      { id: 'two', x: 0, z: 1, yaw: Math.PI },
    ],
    panels: [{ x: 0, y: 0, z: 0, height: 2.6, depth: 0.04, width: 5, loss: 55, open: true }],
    pacedSpeech: true,
    competingSpeech: true,
  })
  const speech = { text: 'East. West. North.', volume: 'normal' as const }
  assert.ok(w.say('one', speech))
  const tape: Tape = {
    version: 1,
    cast: ['one', 'two'].map((role) => ({ role, identity: role, goal: 'listen' })),
    turns: [{ tick: 0, seat: 0, speech, result: { status: 'finished', spoken: true } }],
    frames: [structuredClone(w.state)],
    usage: { attempts: 0, images: 0, tokens: 0, retries: 0, model: 'recorded', unreported: 0 },
  }
  const [line] = entries(tape)
  w.advance(32)
  w.state.panels[0].open = false
  tape.frames.push(structuredClone(w.state))
  assert.equal(audience(tape, line), undefined)
  w.advance(28)
  w.state.panels[0].open = true
  tape.frames.push(structuredClone(w.state))
  w.advance(49)
  tape.frames.push(structuredClone(w.state))
  const original = structuredClone(tape)
  const [heard] = audience(tape, line)!
  assert.equal(heard.at, 28)
  assert.equal(heard.seat, 1)
  assert.equal(heard.sound, 'part')
  assert.equal(heard.text.replace(/\s+/g, ' '), 'East. … North.')
  assert.deepEqual(tape, original)
  assert.equal(audience(tape, { ...line, kind: 'contact' }), undefined)
})
