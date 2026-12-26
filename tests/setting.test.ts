import assert from 'node:assert/strict'
import test from 'node:test'
import { populate, profiles } from '../src/content/setting.ts'
import { dayScene } from '../src/day/room.ts'
import { World } from '../src/world/world.ts'
import { navigationFor, throughWall } from '../src/world/geometry.ts'
import { hear } from '../src/world/acoustics.ts'
import { Replay } from '../src/day/tape.ts'
import layout from './fixtures/workroom.json' with { type: 'json' }
import people from './fixtures/workers.json' with { type: 'json' }

test('explicit floor works beyond the palace and routes around actual walls', () => {
  const { setup } = populate(layout, people)
  const w = new World(setup)
  const [a, b] = w.state.people
  assert.equal(throughWall(a, b, w.state), false)
  assert.equal(throughWall(a, b), true)
  const nav = navigationFor(setup)
  assert.ok(nav.walkable(a))
  assert.ok(!nav.walkable({ x: 8, z: -10 }))
  assert.ok(!nav.walkable({ x: 9.2, z: -10 }))
  assert.equal(nav.clearPath(a, layout.places.Storage), false)
  const path = nav.route(a, layout.places.Storage)
  assert.ok(path && path.length > 1)
  w.enqueue(a.id, { action: 'walk', to: layout.places.Storage })
  const frames = [structuredClone(w.state)]
  const samples = []
  for (let i = 0; i < 10; i++) {
    w.advance(50)
    samples.push(structuredClone(w.state))
    w.advance(10)
    frames.push(structuredClone(w.state))
  }
  assert.ok(Math.hypot(a.x - 10, a.z + 11) < 0.01)
  const r = new Replay({
    version: 1,
    cast: people,
    frames,
    turns: [],
    usage: { model: 'recorded' },
  })
  for (const state of samples.reverse()) assert.deepEqual(r.at(state.tick), state)
  assert.deepEqual(r.at(0), frames[0])
})
test('landmarks and recognized voices are personal and independently mutable', () => {
  const { setup, profiles: known } = populate(layout, people)
  const w = new World(setup)
  const [a, b] = w.state.people
  const first = known.get(a.id),
    second = known.get(b.id)
  assert.ok(!first.destinations.Storage)
  assert.ok(second.destinations.Storage)
  assert.ok(!first.context.places.includes('Storage'))
  assert.notEqual(first.familiar, second.familiar)
  function voice(p, q) {
    w.say(p.id, { text: 'Here.', volume: 'normal' })
    return hear(w.state, q, w.events.at(-1), known.get(q.id).familiar)
  }
  assert.equal(voice(a, b).speaker, 'Visitor')
  assert.equal(voice(b, a).words, 'Here.')
  assert.equal(voice(b, a).speaker, undefined)
  Object.assign(a, layout.places.Storage)
  assert.equal(voice(b, a)?.words, undefined)
  assert.deepEqual(layout.stations[0].z, -9.2)
})
test('body size is a private personal measure and the cast can override a station', () => {
  const custom = structuredClone(layout)
  custom.stations[0].bodyScale = 1.04
  const base = profiles(people)
  assert.equal(populate(custom, base).setup.people[0].bodyScale, 1.04)
  const edited = profiles([{ ...base[0], bodyScale: 0.96 }, base[1]])
  const result = populate(custom, edited)
  assert.equal(result.setup.people[0].bodyScale, 0.96)
  assert.deepEqual(result.profiles, populate(custom, base).profiles)
  assert.equal(custom.stations[0].bodyScale, 1.04)
  for (const bodyScale of [false, 1.11, 0.88, '1'])
    assert.throws(() => profiles([{ ...base[0], bodyScale }]))
})
test('a start and tint override only physical placement, even in an unfamiliar room', () => {
  const draft = profiles(people)
  draft[0].startAt = 'Storage'
  draft[0].fabric = 0xb783c5
  const { setup, profiles: known } = populate(layout, draft)
  const w = new World(setup)
  const [a, b] = w.state.people
  assert.equal(a.id, 'a')
  assert.equal(a.voice, 'one')
  assert.equal(a.x, 10)
  assert.equal(a.z, -11)
  assert.equal(a.yaw, 0)
  assert.equal(a.fabric, 0xb783c5)
  assert.equal(b.fabric, layout.stations[1].fabric)
  assert.ok(!known.get(a.id).context.places.includes('Storage'))
  assert.ok(!Object.hasOwn(known.get(a.id).destinations, 'Storage'))
  assert.equal(layout.stations[0].x, 13)
  assert.equal(layout.stations[0].fabric, undefined)
  assert.equal(profiles(people)[0].startAt, undefined)
  assert.equal(profiles([{ ...draft[0], routine: true }])[0].routine, true)
  assert.throws(() => profiles([{ ...draft[0], routine: 'true' }]))
  for (const place of ['toString', 'Nowhere']) {
    assert.throws(
      () => populate(layout, [{ ...draft[0], startAt: place }]),
      /Unknown starting place/,
    )
  }
  for (const place of [42, ' ', 'a'.repeat(101)])
    assert.throws(() => profiles([{ ...draft[0], startAt: place }]))
  for (const fabric of [-1, 1.5, '0xffffff', 0x1000000])
    assert.throws(() => profiles([{ ...draft[0], fabric }]))
  for (const p of draft) p.startAt = 'Back'
  assert.throws(() => populate(layout, draft), /need more space/)
})
test('same contact logic picks up an unregistered block on an off-origin workbench', () => {
  const { setup } = populate(layout, people)
  const w = new World(setup)
  const a = w.state.people[0]
  Object.assign(a, layout.places.Bench)
  const item = w.state.items[0]
  w.enqueue(a.id, { action: 'reach', hand: 'right', at: { ...item.location.at, y: 1.09 } })
  w.advance(180)
  assert.deepEqual(item.location, { owner: a.id, hand: 'right' })
})
test('check floor bounds, voices, stopping points and placement before play', () => {
  for (const corrupt of [
    (x) => (x.room.floor.near = -15),
    (x) => (x.room.floor.right = NaN),
    (x) => delete x.room.floor,
    (x) => (x.room.westRooms = true),
    (x) => (x.stations[0].voice = 'two'),
    (x) => (x.stations[0].x = 80),
    (x) => (x.places.Back.z = 0),
    (x) => (x.places.Back.yaw = Infinity),
    (x) => delete x.places.Bench,
    (x) => (x.room.items[0].location.at.x = 10),
    (x) => (x.room.items[0].location = { owner: 'b', hand: 'middle' }),
    (x) => (x.room.items[0].anchor = { x: 0, y: 0 }),
    (x) => (x.room.panels[0].open = 'false'),
    (x) => (x.stations[0].id = ''),
  ]) {
    const setting = structuredClone(layout)
    corrupt(setting)
    assert.throws(() => new World(dayScene({ setting, residents: people }).setup))
  }
  for (const familiar of [[-1], [5], [2, 2], ['0']])
    assert.throws(() => profiles([{ ...people[0], familiar }]))
  const cast = profiles(people)
  cast[1].familiar.pop()
  assert.deepEqual(people[1].familiar, [0])
})
