import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { articulate } from '../src/world/acoustics.ts'
import { patience } from '../src/world/turns.ts'
import { localStart } from '../src/day/resume.ts'
import type { Voice } from '../src/world/types.ts'
import room from './fixtures/workroom.json' with { type: 'json' }
import profiles from './fixtures/workers.json' with { type: 'json' }

const normal = (text: string): Voice => ({ volume: 'normal', text })
function conversation(hidden = false, extra = false) {
  const people = structuredClone(room.stations)
  people[1].x = 13
  if (extra) people.push({ ...people[0], id: 'c', voice: 'another', x: 14 })
  const panels = hidden
    ? [{ x: 13, y: 0, z: -11.4, width: 6, depth: 0.08, height: 3, loss: 60 }]
    : []
  return new World({
    ...room.room,
    people,
    panels,
    turnTaking: true,
    competingSpeech: true,
    pacedSpeech: true,
  })
}
const start = (w: World, id = 'a') =>
  w.events.filter((e) => e.kind === 'voice' && e.actor === id).map((e) => e.tick)

test('a quiet reply can wait through a nearby voice while the speaker starts moving', () => {
  const w = conversation()
  const line = normal('Wait, here it is.')
  const end = articulate(line, 0)!.parts.at(-1)!.tick
  assert.ok(w.say('b', line))
  w.advance(20)
  const words = normal('Thank you.')
  assert.equal(w.converse('a', words), 'waiting')
  words.text = 'A later edit.'
  w.enqueue('a', { action: 'turn', yaw: Math.PI * 0.66 })
  w.advance(14)
  assert.ok(w.body('a').yaw !== Math.PI)
  assert.equal(w.body('a').utterance, undefined)
  assert.equal(w.body('a').prepared!.voice.text, 'Thank you.')
  assert.deepEqual(start(w), [])
  assert.equal(w.converse('a', normal('Second line.')), 'busy')
  assert.equal(w.say('a', normal('Try again.')), false)
  const copy = new World(w.save())
  assert.equal(localStart(profiles, room, w.state).moment!.people[0].prepared, undefined)
  assert.ok(w.body('a').prepared)
  w.advance(300)
  copy.advance(300)
  assert.deepEqual(copy.save(), w.save())
  assert.equal(start(w).length, 1)
  assert.ok(start(w)[0] >= end + 9 && start(w)[0] < end + 20)
  assert.equal(w.body('a').prepared, undefined)
  assert.equal(w.body('a').heardThrough, undefined)
})

test('never use a hidden voice, an unfinished suffix or seat order as a cue to wait', () => {
  function compare(text: string, hidden: boolean) {
    const w = conversation(hidden)
    if (text) w.say('b', normal(text))
    w.advance(18)
    const intent = w.converse('a', normal('何事？'))
    w.advance(24)
    return { body: w.body('a'), events: w.events.filter((e) => e.actor === 'a'), intent }
  }
  assert.deepEqual(compare('Keep going.', true), compare('', true))
  assert.equal(compare('', true).intent, 'started')
  assert.deepEqual(compare('Go to the garden.', false), compare('Go to the other room.', false))
  const w = conversation(false, true)
  w.say('b', normal('可以吗？'))
  w.advance(16)
  for (const id of ['c', 'a']) assert.equal(w.converse(id, normal('可以。')), 'waiting')
  w.advance(95)
  assert.deepEqual(start(w), start(w, 'c'))
  assert.equal(start(w).length, 1)
})

test('calls, direct speech and a finite wait permit interruptions', () => {
  for (const volume of ['normal', 'whisper', 'call', 'direct'] as const) {
    const w = conversation()
    w.say('b', normal('慢'.repeat(28) + '。'))
    w.advance(17)
    if (volume === 'direct') assert.ok(w.say('a', normal('Now.')))
    else
      assert.equal(
        w.converse('a', { volume, text: 'Now.' }),
        volume === 'normal' ? 'waiting' : 'started',
      )
    w.advance(200)
    assert.deepEqual(start(w), [17 + (volume === 'normal' ? patience : 0)])
    assert.ok(w.body('b').utterance)
  }
})

test('do not restore a pending reply into a busy mouth or fabricate a future interruption', () => {
  const w = conversation()
  w.say('b', normal('Hi there.'))
  w.advance(12)
  w.converse('a', normal('Hello.'))
  for (const update of [
    { request: 13 },
    { request: NaN },
    { voice: normal(' ') },
    { voice: { volume: 'call', text: 'Now.' } },
  ]) {
    const s = w.save()
    Object.assign(s.state.people[0].prepared!, update)
    assert.throws(() => new World(s))
  }
  const s = w.save()
  s.state.people[0].heardThrough = 15
  assert.throws(() => new World(s))
  assert.throws(() => new World({ ...room.room, turnTaking: true, people: room.stations }))
})
