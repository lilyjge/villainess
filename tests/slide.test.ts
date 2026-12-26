import { test } from 'node:test'
import assert from 'node:assert/strict'
import { paper, stone, desktop } from '../src/content/reach.ts'
import { World } from '../src/world/world.ts'
import {
  contactTick,
  slideTicks,
  exchangeTicks,
  type Item,
  type Slide,
  type Setup,
} from '../src/world/types.ts'
import { entries } from '../src/day/journal.ts'
import { Replay, type Tape } from '../src/day/tape.ts'

const duration = exchangeTicks + 1
const stroke = (item: Omit<Item, 'location'> = stone, x = 0.2, z = 0): Slide => ({
  action: 'slide',
  hand: 'right',
  at: { x: 0, y: 1.06 + item.height, z: 0 },
  delta: { x, z },
})
const x = (w: World) => {
  const l = w.state.items[0].location
  assert.ok('at' in l)
  return l.at.x
}
const start = (setup: Setup, cmd: Slide = stroke()) => {
  const w = new World(setup)
  assert.ok(w.enqueue('reader', cmd))
  return w
}
const failed = (w: World) => w.events.filter((e) => e.kind === 'fail').map((e) => e.why)
for (const load of [paper, stone, { ...stone, kg: 4, grip: 0.23 }])
  test(
    'an open hand translates ' + load.label + ' (' + load.kg + ' kg) over time without a grasp',
    () => {
      const w = start(desktop(load), stroke(load))
      w.advance(contactTick)
      assert.equal(x(w), 0)
      assert.equal(w.body('reader').last, 'contact')
      let prior = 0
      for (let i = 1; i <= slideTicks; i++) {
        w.step()
        const current = x(w)
        assert.ok(current > prior && current - prior < 0.01)
        assert.equal(w.body('reader').active?.contactAt?.x, current)
        prior = current
      }
      w.advance(duration)
      assert.equal(x(w), 0.2)
      assert.deepEqual(failed(w), [])
      assert.equal(w.events.filter((e) => e.kind === 'noise' && e.sound === 'slide').length, 1)
      assert.ok(!w.events.some((e) => e.kind === 'transfer'))
    },
  )
test('friction, support and reach impose independent limits', () => {
  for (const friction of [0.1, 0.9]) {
    const w = start(desktop({ ...stone, friction, kg: 5 }))
    w.advance(duration)
    assert.equal(x(w), friction > 0.5 ? 0 : 0.2)
  }
  assert.throws(() => new World(desktop({ ...stone, friction: -0.1 })))
  const edge = start(desktop(stone), stroke(stone, 0.35))
  edge.advance(duration)
  assert.ok(x(edge) > 0.25 && x(edge) <= 0.27)
  assert.deepEqual(failed(edge), ['obstruction'])
  const farther = desktop(stone)
  farther.people[0].reach = 0.55
  const reach = start(farther, stroke(stone, 0.27))
  reach.advance(duration)
  assert.ok(x(reach) > 0 && x(reach) < 0.27)
  assert.deepEqual(failed(reach), ['out of reach'])
})
test('a narrow gap or a thin obstacle stops even a very small moving item', () => {
  const speck = { ...stone, width: 0.0002, depth: 0.0002 }
  for (const mode of ['gap', 'panel', 'item']) {
    const setup = desktop(speck)
    if (mode === 'gap') {
      const table = setup.tables[0]
      setup.tables = [
        { ...table, x: -0.055, width: 0.32 },
        { ...table, x: 0.2052, width: 0.2 },
      ]
    }
    if (mode === 'panel')
      setup.panels.push({
        x: 0.105,
        z: 0,
        y: 1.06,
        width: 0.0002,
        height: 0.021,
        depth: 0.03,
        loss: 2,
      })
    if (mode === 'item')
      setup.items.push({ ...speck, id: 'other', location: { at: { x: 0.105, y: 1.06, z: 0 } } })
    const w = start(setup)
    w.advance(duration)
    assert.ok(x(w) > 0.09 && x(w) < 0.105, mode + ' ' + x(w))
    assert.deepEqual(failed(w), ['obstruction'])
    assert.deepEqual(new World(w.save()).state, w.state)
  }
})
test('a simultaneous grasp cannot steal an object under pressure and a later stale aim misses', () => {
  const w = start(desktop(stone))
  const { at, hand } = stroke()
  w.enqueue('neighbour', { action: 'reach', hand, at })
  w.advance(duration)
  assert.deepEqual(failed(w), ['obstruction'])
  w.enqueue('neighbour', { action: 'reach', hand, at })
  w.advance(duration)
  assert.deepEqual(failed(w), ['obstruction', 'miss'])
  w.enqueue('neighbour', { action: 'reach', hand, at: { ...at, x: x(w) } })
  w.advance(duration)
  assert.equal(w.events.filter((e) => e.kind === 'transfer').length, 1)
  assert.deepEqual(w.state.items[0].location, { owner: 'neighbour', hand })
})
test('pause, cancel, unsupported work and resume preserve just the completed distance', () => {
  const w = start(desktop(stone))
  w.enqueue('reader', { action: 'unsupported', capability: 'fold' })
  w.advance(contactTick + slideTicks / 2)
  const paused = x(w)
  assert.equal(paused, 0.1)
  const cancelled = new World(w.save())
  cancelled.cancel('reader')
  cancelled.advance(duration)
  assert.equal(x(cancelled), paused)
  assert.ok(w.interrupt('reader', 'voice'))
  w.advance(90)
  assert.equal(x(w), paused)
  assert.ok(w.resume('reader'))
  w.advance(duration)
  assert.equal(x(w), 0.2)
  assert.equal(w.events.filter((e) => e.kind === 'gap').length, 1)
  assert.deepEqual(failed(w), [])
})
test('a replay can start midway and seek across a stroke without duplicating contacts', () => {
  const room = desktop(stone)
  room.floor = { left: -2, right: 2, far: -2, near: 2 }
  const w = start(room)
  const frames = [w.save().state]
  const positions = [x(w)]
  for (let i = 1; i < 180; i++) {
    w.step()
    if (i % 30 === 0 || i === 179) frames.push(w.save().state)
    positions.push(x(w))
  }
  const tape: Tape = {
    version: 1,
    frames,
    turns: [],
    cast: room.people.map((p) => ({ role: p.id, identity: 'Working here', goal: 'Inspect table' })),
    usage: { attempts: 0, images: 0, tokens: 0, retries: 0, unreported: 0, model: 'recorded' },
  }
  const replay = new Replay(tape)
  for (const tick of [0, 92, 168, 75, 93, 119, 94, 179, 73, 74]) {
    const where = replay.at(tick).items[0].location
    assert.ok('at' in where)
    assert.equal(where.at.x, positions[tick])
  }
  assert.deepEqual(entries(tape), [
    { seat: 0, kind: 'contact', tick: contactTick + 1, words: 'Slid · ' + stone.label },
  ])
})
test('impossible commands and occupied hands leave other property undisturbed', () => {
  const room = desktop(stone)
  room.items.push({ ...paper, location: { owner: 'reader', hand: 'right' } })
  const w = start(room)
  for (const delta of [0, Infinity, NaN, 0.361])
    assert.ok(!w.enqueue('reader', stroke(stone, delta)))
  w.advance(duration)
  assert.deepEqual(failed(w), ['occupied'])
  assert.equal(x(w), 0)
})
