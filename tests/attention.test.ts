import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { storage, gallery } from '../src/content/storage.ts'
import { Run } from '../src/perception/run.ts'
import { replay } from '../src/perception/attention.ts'
import { encode, structuredTouch } from '../src/perception/adapter.ts'
import type { Context } from '../src/perception/evidence.ts'
import type { Vision } from '../src/perception/sensors.ts'

const context: Context = {
  goal: 'Finish the embroidery',
  places: ['gallery', 'courtyard'],
  memories: [
    {
      tick: 0,
      kind: 'past life',
      source: 'my recollection',
      text: 'I left a box here.',
      uncertainty: 0.5,
    },
  ],
}
const recorded: Vision = (_s, _p, frame) => ({
  width: 20,
  height: 10,
  luma: Array(200).fill(0),
  png: 'recorded-' + frame,
})
const cuff = { site: 'left cuff', direction: 'against', strength: 0.18 } as const
const tug = { site: 'left cuff', direction: 'outward', strength: 0.85 } as const
function run(vision = recorded) {
  const { setup } = storage(gallery)
  const w = new World({ ...setup, coldPerSecond: 0.24 })
  return new Run(w, vision, {
    recordRaw: true,
    profiles: new Map([['first', { context, focus: 'busy' }]]),
  })
}

test('a resting sleeve recedes, a tug interrupts once, and cold builds during focused work', () => {
  const r = run(),
    c = r.channel('first')
  r.world.enqueue('first', { action: 'wait', ticks: 420 })
  for (let i = 0; i <= 240; i++) {
    if (i % 5 === 2 && i < 70) r.world.stimulate('first', cuff)
    if (i === 73) r.world.stimulate('first', tug)
    if (i === 91) r.world.stimulate('first', cuff)
    if (i === 111) c.inspect = true
    if (i === 0) r.capture()
    else r.step()
  }
  const picks = replay(c.stream)
  assert.deepEqual(
    picks.map((p) => p.tick),
    [0, 80, 120, 210],
  )
  assert(picks[1].triggers.includes('touch'))
  assert.equal(picks[1].sensations.filter((e) => e.sense === 'touch').length, 1)
  assert(picks[2].triggers.includes('inspection'))
  assert(picks[2].sensations.some((e) => e.sense === 'touch' && e.strength === cuff.strength))
  assert(picks[3].triggers.includes('cold'))
  assert(r.world.body('first').cold > 0.95)
  const raw = c.stream.flatMap((b) => b.observations)
  assert(raw.filter((e) => e.sense === 'touch').length > 10)
  assert(
    !r
      .channel('second')
      .stream.flatMap((b) => b.observations)
      .some((e) => e.sense === 'touch'),
  )
  assert.equal(r.counts.draws, 2 * 25)
})

test('an outstanding reply does not suspend sensing, and coincident cues select one earlier view', () => {
  const r = run((s, p, f) => {
    const image = recorded(s, p, f)!
    if (s.tick === 40 && p.id === 'first') image.luma.fill(200, 0, 36)
    return image
  })
  r.capture()
  const c = r.channel('first')
  c.pending = true
  r.advance(37)
  r.world.say('second', { text: 'Look here.', volume: 'normal' })
  r.world.stimulate('first', tug)
  r.advance(42)
  assert.equal(c.latest?.selected.tick, 0)
  c.pending = false
  r.step()
  assert.deepEqual(
    r.input('first')?.images.map((i) => i.tick),
    [40, 80],
  )
  assert.deepEqual(r.input('first')?.triggers, ['voice', 'touch', 'change'])
  assert.equal(r.counts.draws, 18)
  assert.equal(r.counts.calls + r.counts.retries, 0)
  assert.equal(r.moments.filter((m) => m.witnesses.length > 0).length, 2)
  assert.equal(r.input('second')?.tick, 0)
  const book = JSON.parse(JSON.stringify(r.archive()))
  assert(book.moments.some((m) => m.state.tick === 40))
  const witness = book.moments.at(-1).witnesses[0]
  c.context.goal = 'A later task'
  assert.deepEqual(encode(witness.selected, witness.personal), r.input('first'))
  assert.equal(r.input('first')?.personal.goal, context.goal)
})

test('replaying the same private recording changes only the encoding of a touch', () => {
  const r = run()
  r.advance(55)
  r.world.stimulate('first', tug)
  r.advance(150)
  const tape = JSON.stringify(r.channel('first').stream)
  const first = replay(JSON.parse(tape)),
    second = replay(JSON.parse(tape))
  const text = first.map((p) => encode(p, context))
  const data = second.map((p) => encode(p, context, structuredTouch))
  assert.deepEqual(first, second)
  assert.notDeepEqual(text, data)
  assert.deepEqual(
    text.map(({ sensations, ...x }) => x),
    data.map(({ sensations, ...x }) => x),
  )
  assert.deepEqual(
    text.map((p) => p.sensations.map((e) => [e.tick, e.sense])),
    data.map((p) => p.sensations.map((e) => [e.tick, e.sense])),
  )
  assert.match(JSON.stringify(text), /strong outward pull on my left cuff/)
  assert(!JSON.stringify(data).includes('pull on my'))
  assert(!/private|bamboo|first|second|luma|command|capability/.test(JSON.stringify(text)))
  assert.equal(text[0].personal.memories[0].kind, 'past life')
})

test('self-motion does not trigger optical alarms and quiet scenes still get periodic checks', () => {
  const r = run((s, p, f) => {
    const image = recorded(s, p, f)!
    image.luma.fill(f % 2 === 0 ? 250 : 0)
    return image
  })
  r.world.enqueue('first', { action: 'walk', to: { x: 1.4, z: 5.5 } })
  r.advance(130)
  const picks = replay(r.channel('first').stream)
  assert.deepEqual(
    picks.map((p) => p.triggers),
    [['initial'], ['periodic']],
  )
})

test('a blocked walk yields local pressure and a stop without explaining the obstacle', () => {
  const r = run()
  r.world.enqueue('first', { action: 'walk', to: { x: 1.4, z: -8 } })
  r.advance(130)
  const picks = replay(r.channel('first').stream)
  assert(picks.at(-1)!.triggers.includes('progress'))
  assert(picks.at(-1)!.sensations.some((e) => e.sense === 'touch' && e.site === 'feet'))
  assert.equal(r.world.body('first').active, null)
  assert(!/blocked path|second|fail/.test(JSON.stringify(r.input('first'))))
})
