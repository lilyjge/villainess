import { test } from 'node:test'
import assert from 'node:assert/strict'
import { recordRoutines } from '../src/day/capture.ts'
import { Replay } from '../src/day/tape.ts'
import { Listening } from '../src/perception/listening.ts'
import { Sensors } from '../src/perception/sensors.ts'
import type { Sound } from '../src/perception/evidence.ts'
import { World } from '../src/world/world.ts'
import room from './fixtures/workroom.json' with { type: 'json' }

function hear(text: string, open = (_t: number) => true, links = true) {
  const people = structuredClone(room.stations)
  people[1].x = 13
  const screen = {
    x: 13,
    z: -11.45,
    y: 0,
    width: 4,
    depth: 0.08,
    height: 2.5,
    open: true,
    loss: 60,
  }
  const w = new World({
    ...room.room,
    pacedSpeech: true,
    voiceMemory: links ? 'phrases' : true,
    people,
    panels: [screen],
  })
  const ear = new Sensors(() => ({ width: 1, height: 1, png: 'test', luma: [0] }))
  assert.ok(w.say('b', { volume: 'normal', text }))
  const sounds: Sound[] = []
  let next = 0
  while (w.state.tick < 400) {
    w.state.panels[0].open = open(w.state.tick + 1)
    w.step()
    for (const e of ear.sample(w.state, w.body('a'), w.events.slice(next)))
      if (e.sense === 'hearing') sounds.push(e)
    next = w.events.length
  }
  return sounds
}

test('only the listener’s own past acoustic boundary can link successive audible words', () => {
  const a = hear('不用了，劳烦你了。')
  const b = hear('不用了，先放一放。')
  assert.deepEqual(a.slice(0, 1), b.slice(0, 1))
  assert.deepEqual(
    a.map((e) => [e.tick, e.words, e.continuesAt]),
    [
      [44, '不用了，', undefined],
      [100, '劳烦你了。', 44],
    ],
  )
  assert.deepEqual(
    hear('不用了，劳烦你了。', (t) => t > 44).map((e) => e.continuesAt),
    [undefined],
  )
  assert.deepEqual(
    hear('不用了，劳烦你了。', (t) => t <= 44),
    a.slice(0, 1),
  )
  assert.ok(hear('不用了，劳烦你了。', (t) => t !== 56).every((e) => !e.continuesAt))
  const line = hear("No, thank you. I've eaten already.")
  assert.ok(line.length >= 3)
  for (const [i, e] of line.entries()) {
    assert.equal(e.continuesAt, line[i - 1]?.tick)
    assert.ok(!e.speaker && !('stream' in e) && !('timbre' in e))
  }
  assert.deepEqual(
    line.map(({ continuesAt, ...e }) => e),
    hear("No, thank you. I've eaten already.", undefined, false),
  )
})

test('a changed timbre, simultaneous sound, gap or masking can break acoustic continuity', () => {
  const compare = (option: string) => {
    const people = [
      ...room.stations,
      {
        ...room.stations[1],
        x: 14,
        id: 'c',
        voice: option === 'alike' ? room.stations[1].voice : 'third',
      },
    ]
    const s = new World({ ...room.room, people, voiceMemory: 'phrases' }).state
    const listener = new Listening()
    const result: Sound[] = []
    const receive = (id: string, tick: number, words?: string) =>
      listener.receive(
        id,
        {
          tick,
          sense: 'hearing',
          sound: 'voice',
          bearing: 'ahead',
          strength: 'loud',
          ...(words ? { words } : { masked: true }),
        },
        result,
      )
    for (let tick = 1; tick <= 41; tick++) {
      s.tick = tick
      if (tick === 20) {
        receive('b', tick, '来，')
        if (option === 'tied') receive('c', tick, '走。')
      }
      if (tick === 30 && option === 'mask') receive('c', tick)
      if (tick === (option === 'gap' ? 41 : 40))
        receive(['alike', 'other'].includes(option) ? 'c' : 'b', tick, '看。')
      listener.advance(s, result)
    }
    return result
  }
  assert.equal(compare('same').at(-1)!.continuesAt, 20)
  // A second speaker sounding alike at the same instant can fool this ear.
  assert.deepEqual(compare('alike'), compare('same'))
  for (const option of ['tied', 'mask', 'other', 'gap'])
    assert.equal(compare(option).at(-1)!.continuesAt, undefined, option)
})

test('a remembered continuation in a recording cannot reach into the future', () => {
  const tape = recordRoutines(3)
  const parts = [{ tick: 50, ref: 'sense:17', words: 'thank you.' }]
  tape.turns.push({
    seat: 0,
    opened: 60,
    tick: 120,
    result: { status: 'finished' },
    focus: [{ kind: 'hearing', reason: 'cue', tick: 33, words: 'No,', continuation: parts }],
  })
  assert.equal(new Replay(tape).end, 180)
  for (const tick of [31, 33, 61, 110, NaN]) {
    parts[0].tick = tick
    assert.throws(() => new Replay(tape))
  }
  parts[0].tick = 50
  parts.push({ ...parts[0], tick: 51 })
  assert.throws(() => new Replay(tape))
})
