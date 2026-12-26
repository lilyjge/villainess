import test from 'node:test'
import assert from 'node:assert/strict'
import { cast, court, places } from '../src/day/room.ts'
import { Rounds } from '../src/day/rounds.ts'
import { World } from '../src/world/world.ts'
import { navigationFor } from '../src/world/geometry.ts'
import { distance } from '../src/core/plan.ts'
import { hear } from '../src/perception/sensors.ts'
import { outerCourt } from '../src/content/storage.ts'

test('all named places connect across the wing, gallery and moon gate', () => {
  const { setup } = court()
  const nav = navigationFor(setup)
  for (const [a, from] of Object.entries(places))
    for (const [b, to] of Object.entries(places)) {
      const route = nav.route(from, to)
      assert.ok(route, a + ' to ' + b)
      let last = from
      for (const p of route) {
        assert.ok(nav.clearPath(last, p))
        last = { ...p, yaw: 0 }
      }
    }
  assert.equal(nav.clearPath(places.Chamber, places['Reception room']), false)
  assert.equal(nav.clearPath(places['Reception room'], places.Gallery), true)
})

test('the open doorway carries words, the solid return blocks them', () => {
  const w = new World(court(cast.slice(0, 2)).setup)
  const [a, b] = w.state.people
  Object.assign(a, { x: -4, z: -2.05 })
  Object.assign(b, { x: -1, z: -2.05 })
  const words = () => {
    w.say(a.id, { text: 'Good morning', volume: 'normal' })
    return hear(w.state, b, w.events.at(-1)!)?.words
  }
  assert.equal(words(), 'Good morning')
  a.z = b.z = -0.5
  assert.equal(words(), undefined)
})

test('ordinary rounds adapt to contact, preserve separation and continue beyond a delivery', () => {
  const r = new Rounds()
  let bows = 0,
    speech = 0
  const routes = new Map<string, Set<string>>()
  for (let tick = 0; tick < 60 * 180; tick++) {
    r.step()
    const s = r.world.state
    for (const [i, p] of s.people.entries()) {
      for (const other of s.people.slice(i + 1)) assert.ok(distance(p, other) >= 0.65)
      const route = routes.get(p.id) ?? new Set()
      for (const [place, mark] of Object.entries(places))
        if (distance(p, mark) < 0.12) route.add(place)
      routes.set(p.id, route)
      if (p.active?.start === tick) {
        if (p.active.command.action === 'bow') bows++
        if (p.active.command.action === 'speak') speech++
      }
    }
  }
  for (const route of routes.values()) assert.ok(route.size >= 3, [...route].join(','))
  assert.ok(bows && speech)
  assert.deepEqual(r.world.state.items[0].location, {
    at: { x: -4.75, y: 1.015, z: 2.02 },
  })
  assert.ok(r.world.events.length < 10000)
})

test('a remembered reach can miss and the same motions can move a different load', () => {
  for (const moved of [false, true]) {
    const r = new Rounds(cast.slice(0, 2))
    const s = r.world.state
    const at = { x: moved ? 1.65 : 1.28, y: 1.015, z: 3.54 }
    s.items = [{ ...outerCourt.object, location: { at } }]
    for (let i = 0; i < 900; i++) r.step()
    assert.deepEqual(s.items[0].location, {
      at: moved ? at : { x: -4.75, y: 1.015, z: 2.02 },
    })
  }
})

test('a known destination permits an adjacent stop and a final gaze when occupied', () => {
  const { setup } = court(cast.slice(0, 2))
  const mark = places['Chamber desk']
  Object.assign(setup.people[0], mark)
  Object.assign(setup.people[1], { x: mark.x + 1.11, z: mark.z })
  const w = new World(setup)
  const p = w.state.people[1]
  w.enqueue(p.id, {
    action: 'walk',
    to: { x: mark.x, z: mark.z },
    facing: mark.yaw,
    pitch: mark.pitch,
  })
  w.advance(240)
  assert.equal(p.active, null)
  assert.equal(p.last, 'arrive')
  assert.ok(distance(p, mark) > 0.65 && distance(p, mark) < 0.85)
  assert.ok(Math.abs(Math.cos(p.yaw) + 1) < 0.01)
  assert.equal(p.gaze.pitch, mark.pitch)
})

test('a later dispatch at the same tick updates a streaming spectator once', async () => {
  const { Replay, profiles } = await import('../src/day/tape.ts')
  const w = new World(court(cast.slice(0, 1)).setup)
  const spectator = new Replay({
    version: 1,
    frames: [w.save().state],
    cast: profiles(cast.slice(0, 1)),
    turns: [],
    usage: { attempts: 0, images: 0, tokens: 0, retries: 0, model: 'recorded', unreported: 0 },
  })
  w.enqueue(w.state.people[0].id, { action: 'bow', lowerEyes: true })
  spectator.tape.frames[0] = w.save().state
  assert.deepEqual(spectator.at(0), w.state)
  w.advance(60)
  spectator.tape.frames.push(w.save().state)
  w.advance(0)
  assert.deepEqual(spectator.at(60), w.state)
  assert.equal(spectator.at(0).people[0].queue.length, 1)
  assert.throws(() => profiles([]))
  assert.throws(() => profiles([{ ...cast[0], goal: '  ' }]))
})

test('a hearing reflex uses an audible bearing, yields to a deliberate look and survives a seek', () => {
  for (const side of [-1, 1]) {
    const w = new World(court(cast.slice(0, 2)).setup)
    const [a, b] = w.state.people
    Object.assign(a, { x: side * 1.38, z: 0 })
    Object.assign(b, { x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 0.04 } })
    w.say(a.id, { text: '劳驾，能请教您一件事么？', volume: 'normal' })
    w.advance(10)
    assert.equal(b.gaze.yaw, 0)
    const copy = new World(w.save())
    w.advance(35)
    assert.ok(b.gaze.yaw * side > 0.8)
    assert.ok(w.body(a.id).speechUntil! > 100)
    w.advance(90)
    copy.advance(125)
    assert.deepEqual(copy.state, w.state)
    assert.equal(b.gaze.yaw, 0)
    w.say(a.id, { text: 'Are you there?', volume: 'normal' })
    w.enqueue(b.id, { action: 'look', gaze: { yaw: -side * 0.48, pitch: 0.26 } })
    w.advance(40)
    assert.equal(b.gaze.yaw, -side * 0.48)
    assert.equal(b.glance, undefined)
  }
})

test('a wall and an inaudible whisper leave the gaze and hands alone', () => {
  const w = new World(court(cast.slice(0, 2)).setup)
  const [a, b] = w.state.people
  Object.assign(b, { x: -1, z: -0.5, yaw: 0, gaze: { yaw: 0, pitch: 0.06 } })
  Object.assign(a, { x: -4, z: -0.5 })
  w.say(a.id, { text: 'Good morning.', volume: 'normal' })
  assert.equal(b.glance, undefined)
  Object.assign(a, { x: 1.87, z: -0.5 })
  w.say(a.id, { text: 'Good morning.', volume: 'whisper' })
  w.advance(60)
  assert.equal(b.glance, undefined)
  assert.equal(b.gaze.yaw, 0)
  assert.equal(b.revision, 0)
})

test('a walk and a finite fixation share one clock and survive a restore', () => {
  const { setup } = court(cast.slice(0, 1))
  const w = new World(setup)
  const plain = new World(setup)
  const [p] = w.state.people
  const goal = places.Courtyard
  for (const world of [w, plain]) {
    world.enqueue(p.id, { action: 'walk', to: goal, facing: goal.yaw })
    world.advance(60)
  }
  const mark = { x: 1.1, y: 1.31, z: -3.4 }
  w.fixate(p.id, mark)
  w.advance(21)
  const restored = new World(w.save())
  const yaw = p.gaze.yaw
  mark.z = 2
  w.advance(33)
  restored.advance(33)
  plain.advance(54)
  assert.deepEqual(restored.save(), w.save())
  assert.ok(Math.abs(p.gaze.yaw - yaw) > 0.09)
  assert.equal(p.fixation.target.z, -3.4)
  for (const key of ['x', 'z', 'yaw', 'stride']) assert.equal(p[key], plain.state.people[0][key])
  w.advance(500)
  plain.advance(500)
  assert.deepEqual(w.state, plain.state)
  assert.equal(p.last, 'arrive')
  assert.equal(p.fixation, undefined)
  assert.equal(w.fixate(p.id, { yaw: NaN, pitch: 0 }), false)
  assert.equal(w.fixate(p.id, { x: 0, y: Infinity, z: 1 }), false)
  w.fixate(p.id, { yaw: 0.35, pitch: 0.15 })
  w.cancel(p.id)
  assert.equal(p.fixation, undefined)
})

test('a movement preview knows only personal destinations in an unrelated room', async () => {
  const { default: layout } = await import('./fixtures/workroom.json', { with: { type: 'json' } })
  const { default: people } = await import('./fixtures/workers.json', { with: { type: 'json' } })
  const sample = new Rounds(people, 93, layout)
  const other = new Rounds(
    people.map((p) => ({ ...p, goal: 'An entirely different intention.' })),
    93,
    layout,
  )
  const seen = [new Set(), new Set()]
  for (let i = 0; i < 60 * 60; i++) {
    sample.step()
    other.step()
    sample.minds.forEach((m, i) => {
      if (m.destination) seen[i].add(m.destination)
    })
    if (!(i % 60)) assert.deepEqual(sample.world.state, other.world.state)
  }
  assert.deepEqual(seen, [new Set(['Back', 'Bench']), new Set(['Back', 'Bench', 'Storage'])])
  assert.ok(!sample.world.events.some((e) => e.kind === 'voice'))
})

test('a stranger without place knowledge may listen and look around without inheriting a route', () => {
  const residents = cast.slice(0, 2).map((p) => ({ ...p, knownPlaces: [], familiar: [] }))
  const sample = new Rounds(residents)
  sample.world.enqueue('resident-0', {
    action: 'speak',
    voice: { volume: 'call', text: 'Hello.' },
    ticks: 42,
  })
  for (let i = 0; i < 60 * 5; i++) sample.step()
  assert.equal(sample.minds[1].heard[0]?.words, 'Hello.')
  assert.equal(sample.minds[1].heard[0]?.speaker, undefined)
  assert.ok(
    !sample.world.events.some(
      (e) => e.kind === 'start' && ['walk', 'reach'].includes(e.command.action),
    ),
  )
})
