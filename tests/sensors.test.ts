import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { hear, Sensors } from '../src/perception/sensors.ts'
import { testimony } from '../src/perception/evidence.ts'
import type { Vision } from '../src/perception/sensors.ts'
import type { Sound } from '../src/perception/evidence.ts'
import { listeners as setup, normal, quiet, names } from '../src/content/voices.ts'

function listen(w: World, id: string, familiar?: Map<string, string>) {
  return hear(w.state, w.body(id), w.events.at(-1)!, familiar)
}

test('speech resolves as words, voice alone or silence by distance, door and loudness', () => {
  const w = new World(setup)
  w.say('speaker', normal)
  assert.equal(listen(w, 'near')?.words, normal.text)
  assert.equal(listen(w, 'near')?.speaker, undefined)
  assert.equal(listen(w, 'near', names)?.speaker, 'my neighbour')
  assert.deepEqual(listen(w, 'across', names), {
    sense: 'hearing',
    tick: 0,
    sound: 'voice',
    bearing: 'ahead',
    strength: 'faint',
  })
  assert.equal(listen(w, 'far'), null)
  w.say('speaker', quiet)
  assert.equal(listen(w, 'near', names)?.words, normal.text)
  assert.equal(listen(w, 'near', names)?.speaker, undefined)
  assert.equal(listen(w, 'across'), null)
  w.enqueue('speaker', { action: 'open', at: { x: 0, y: 1.15, z: 0 }, hand: 'left' })
  w.advance(140)
  assert.equal(w.state.panels[0].open, true)
  const noise = w.events.find((e) => e.kind === 'noise')!
  assert.equal(hear(w.state, w.body('across'), noise)?.sound, 'slide')
  w.say('speaker', normal)
  assert.equal(listen(w, 'across', names)?.speaker, 'my neighbour')
  assert.equal(listen(w, 'far', names)?.words, normal.text)
  w.say('speaker', quiet)
  assert.equal(listen(w, 'far', names)?.words, undefined)
  assert.equal(listen(w, 'far')?.sound, 'voice')
})

test('testimony can disagree with a guess and never transfers a view or private identifiers', () => {
  const w = new World(setup)
  w.say('speaker', normal)
  assert.equal(testimony(listen(w, 'across')!, 0.5), null)
  const claim = testimony(listen(w, 'near', names)!, 0.4)
  assert.deepEqual(claim, {
    kind: 'testimony',
    tick: 0,
    source: 'my neighbour',
    text: normal.text,
    uncertainty: 0.4,
  })
  const guess = {
    kind: 'guess',
    source: 'my inference',
    tick: 1,
    uncertainty: 0.8,
    text: 'It was a cart.',
  }
  assert(!/contralto|speaker|png/.test(JSON.stringify([claim, guess])))
  const renamed = structuredClone(setup)
  renamed.people.find((p) => p.id === 'speaker')!.id = 'other identity'
  const other = new World(renamed)
  other.say('other identity', normal)
  assert.deepEqual(listen(other, 'near', names), listen(w, 'near', names))
})

// A recorded single-pixel fixture. The GPU suite supplies full gallery frames.
const pixel: Vision = () => ({
  width: 1,
  height: 1,
  luma: [0],
  png: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
})
test('touch and temperature arrive independently without causing a draw or revealing the audit', () => {
  const w = new World({ ...setup, coldPerSecond: 0.12 })
  const draws: number[] = []
  const s = new Sensors((...args) => {
    draws.push(args[0].tick)
    return pixel(...args)
  })
  const recorded = []
  let cursor = 0
  for (let t = 0; t <= 31; t++) {
    if (t) w.step()
    if (t === 2) w.enqueue('near', { action: 'unsupported', capability: 'weave' })
    if (t === 7) w.stimulate('near', { site: 'left cuff', direction: 'outward', strength: 0.8 })
    if (t === 9) w.say('speaker', normal)
    recorded.push(...s.sample(w.state, w.body('near'), w.events.slice(cursor)))
    cursor = w.events.length
  }
  assert.deepEqual(draws, [0, 10, 20, 30])
  assert.deepEqual(
    recorded.filter((e) => e.sense === 'cold').map((e) => e.tick),
    [0, 15, 30],
  )
  assert.equal(recorded.find((e) => e.sense === 'touch')!.tick, 7)
  assert.equal((recorded.find((e) => e.sense === 'hearing') as Sound).words, normal.text)
  assert(!/weave|contralto|unsupported|gap|actor|world|command/.test(JSON.stringify(recorded)))
  assert(w.events.some((e) => e.kind === 'gap'))
  assert.throws(
    () => new Sensors(() => null).sample({ ...w.state, tick: 0 }, w.body('near'), []),
    /Missing first-person/,
  )
})
