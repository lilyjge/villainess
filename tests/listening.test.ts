import assert from 'node:assert/strict'
import { test } from 'node:test'
import { articulate } from '../src/world/acoustics.ts'
import { Sensors } from '../src/perception/sensors.ts'
import { World } from '../src/world/world.ts'
import type { Sound } from '../src/perception/evidence.ts'
import type { Voice } from '../src/world/types.ts'
import room from './fixtures/workroom.json' with { type: 'json' }

const say = (text: string): Voice => ({ volume: 'normal', text })
function listen(text: string, open: (tick: number) => boolean = () => true, third?: string) {
  const people = structuredClone(room.stations)
  people[1].x = 13
  if (third) people.push({ ...people[1], id: 'c', voice: 'three', x: 14 })
  const screen = {
    x: 13,
    z: -11.45,
    y: 0,
    width: 5,
    depth: 0.07,
    height: 2.6,
    open: false,
    loss: 60,
  }
  const world = new World({ ...room.room, pacedSpeech: true, people, panels: [screen] })
  const panel = world.state.panels[0]
  const vision = () => ({ width: 1, height: 1, png: 'test', luma: [0] })
  const ear = new Sensors(vision)
  const own = new Sensors(vision)
  let before = 0
  const heard: Sound[] = []
  const speaking: [number, boolean][] = []
  assert.ok(world.say('b', say(text)))
  if (third) assert.ok(world.say('c', say(third)))
  assert.equal(world.say('b', say('Must not overlap.')), false)
  for (let tick = 0; tick < 250; tick++) {
    panel.open = open(tick)
    if (tick > 0) world.step()
    const events = world.events.slice(before)
    for (const e of ear.sample(world.state, world.body('a'), events))
      if (e.sense === 'hearing') heard.push(e)
    for (const e of own.sample(world.state, world.body('b'), events))
      if (e.sense === 'body') speaking.push([tick, e.speaking!])
    before = world.events.length
  }
  assert.ok(!ear.listening.busy)
  return { heard, speaking, world }
}
test('only completed words travel, independently of spectator captions and future text', () => {
  const { heard, speaking } = listen('Wait. East!')
  assert.deepEqual(
    heard.map(({ words, tick }) => [tick, words]),
    [
      [28, 'Wait.'],
      [52, 'East!'],
    ],
  )
  assert.deepEqual(speaking, [
    [0, true],
    [52, false],
  ])
  assert.deepEqual(listen('Wait. A much longer sentence!').heard[0], heard[0])
  assert.deepEqual(listen('Wait. East!', () => false).heard, [])
  assert.equal(articulate(say('   '), 0), null)
})
test('a changing door can drop a prefix, suffix or one intervening syllable without joining the rest', () => {
  const spoken = (opened: (n: number) => boolean) =>
    listen('花开了，过来看看。', opened).heard.map((e) => [e.tick, e.words])
  assert.deepEqual(
    spoken((t) => t > 44),
    [[100, '过来看看。']],
  )
  assert.deepEqual(
    spoken((t) => t <= 44),
    [[44, '花开了，']],
  )
  assert.deepEqual(
    spoken((t) => t !== 24),
    [
      [44, '花'],
      [44, '了，'],
      [100, '过来看看。'],
    ],
  )
  const hidden = listen("We'll go now.", (t) => t < 32)
  assert.deepEqual(
    hidden.heard.map((e) => e.words),
    ["We'll"],
  )
  assert.deepEqual(hidden.heard, listen("We'll slip away.", (t) => t < 32).heard)
})
test('two unfamiliar voices in the same direction do not become one invented utterance', () => {
  const { heard } = listen('Turn left.', () => true, 'Keep back.')
  assert.deepEqual(
    heard.map((e) => e.words),
    ['Turn left.', 'Keep back.'],
  )
  assert.ok(heard.every((e) => !e.speaker && !('actor' in e)))
})
test('speech follows the moving mouth across a save, with no duplicate starts', () => {
  const world = new World({ ...room.room, pacedSpeech: true, people: room.stations })
  world.say('b', say('On my way.'))
  world.enqueue('b', { action: 'walk', to: { x: 15, z: -8 } })
  world.advance(15)
  const clone = new World(world.save())
  clone.advance(110)
  world.advance(110)
  assert.deepEqual(clone.save(), world.save())
  const emitted = world.events.filter((e) => e.kind === 'word')
  assert.equal(emitted.length, 3)
  assert.notEqual(emitted[0].at.z, emitted[2].at.z)
  assert.equal(world.events.filter((e) => e.kind === 'voice').length, 1)
})

test('a resemblance belongs to the listening ear and expires without giving a name', () => {
  const people = structuredClone(room.stations)
  people.push({ ...people[1], id: 'c', voice: 'three', x: 14 })
  const w = new World({ ...room.room, people, pacedSpeech: true, voiceMemory: true })
  const vision = () => ({ width: 1, height: 1, png: 'x', luma: [0] })
  const a = new Sensors(vision)
  const b = new Sensors(vision)
  const known = new Sensors(vision, new Map([['two', 'Familiar friend']]))
  const sample = (
    tick: number,
    listener: Sensors,
    sources = ['b'],
    volume: Voice['volume'] = 'call',
  ) => {
    w.state.tick = tick
    const events = sources.map((actor) => ({
      actor,
      tick,
      kind: 'word' as const,
      voice: { volume, text: 'Hullo!' },
      at: { x: 13, y: 1.55, z: -12 },
    }))
    return listener
      .sample(w.state, w.body('a'), events)
      .filter((e): e is Sound => e.sense === 'hearing')
  }
  for (const ear of [a, b, known]) {
    sample(10, ear)
    sample(100, ear, ear === b ? ['b', 'c'] : ['b'])
  }
  assert.equal(sample(350, a, ['b'], 'normal')[0].similarVoiceAt, undefined)
  const clue = sample(600, a)[0]
  assert.equal(clue.similarVoiceAt, 100)
  assert.equal(clue.speaker, undefined)
  assert.equal(sample(600, b)[0].similarVoiceAt, undefined)
  assert.equal(sample(600, known)[0].speaker, 'Familiar friend')
  assert.equal(sample(610, known)[0].similarVoiceAt, undefined)
  assert.equal(sample(622, a)[0].similarVoiceAt, undefined)
  assert.equal(sample(19000, a)[0].similarVoiceAt, undefined)
})
