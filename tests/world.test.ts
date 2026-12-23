import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gallery, outerCourt, storage } from '../src/content/storage.ts'
import { clearance, distance, hall } from '../src/core/plan.ts'
import { enclosed, held, lidPoint, resting, top } from '../src/world/geometry.ts'
import { World } from '../src/world/world.ts'
import { contactTick, exchangeTicks } from '../src/world/types.ts'
import type { Command, Setup, XYZ } from '../src/world/types.ts'

const reopen = (w: World) => new World(JSON.parse(JSON.stringify(w.save())))
const transfers = (w: World) => w.events.filter((e) => e.kind === 'transfer')
const failures = (w: World) => w.events.filter((e) => e.kind === 'fail').map((e) => e.why)
const aim: XYZ = { x: 0, y: 1.075, z: 0 }
const reach: Command = { action: 'reach', hand: 'right', at: aim }
function opposite(): Setup {
  return {
    people: [
      { id: 'a', x: -0.123, z: 0.51, yaw: Math.PI },
      { id: 'b', x: 0.123, z: -0.51, yaw: 0 },
    ],
    items: [{ ...gallery.object, location: { at: { ...aim, y: aim.y - gallery.object.height } } }],
    tables: [{ x: 0, y: 0, z: 0, width: 0.62, depth: 0.32, height: aim.y - gallery.object.height }],
    panels: [],
    cases: [],
  }
}

for (const content of [gallery, outerCourt]) {
  test('put away and later uncover a ' + content.object.label + ' using only room data', () => {
    const { setup, putAway, look, inside } = storage(content)
    const w = new World(setup)
    w.enqueue('first', ...putAway)
    w.advance(1600)
    const box = w.state.cases[0],
      item = w.state.items[0]
    assert.deepEqual(failures(w), [])
    assert.deepEqual(item.location, { at: inside })
    assert(enclosed(box, resting(item)!))
    assert.equal(box.angle, 0)
    assert.deepEqual(
      transfers(w).map((e) => e.actor),
      ['first', 'first'],
    )
    // No privileged access to the contents, even with an exact prior point.
    w.enqueue('second', ...look.slice(0, 3), { ...reach, at: inside })
    w.advance(900)
    assert.deepEqual(failures(w), ['blocked motion'])
    assert.deepEqual(item.location, { at: inside })
    w.enqueue('second', ...look.slice(3), { ...reach, at: inside })
    w.advance(600)
    assert.equal(box.angle, Math.PI / 2)
    assert.equal(held(w.state, w.body('second'), 'right'), item)
    assert.equal(transfers(w).length, 3)
    assert(
      w.events.every((e, i, all) => Number.isInteger(e.tick) && (!i || all[i - 1].tick <= e.tick)),
    )
  })
}

test('simultaneous steps, independent attention and body collisions on the gallery floor', () => {
  const room = opposite()
  room.items = []
  room.tables = []
  const w = new World(room)
  const [a, b] = w.state.people
  w.enqueue(a.id, { action: 'walk', to: { x: a.x, z: -2 } })
  w.enqueue(b.id, { action: 'walk', to: { x: b.x, z: 2 } })
  w.advance(5)
  assert(a.z < 0.51 && b.z > -0.51)
  for (let i = 0; i < 180; i++) {
    w.step()
    assert(distance(a, b) >= 2 * clearance)
  }
  assert.deepEqual(failures(w), ['blocked path', 'blocked path'])
  w.enqueue(
    a.id,
    { action: 'look', gaze: { yaw: 0.91, pitch: 0.44 } },
    { action: 'wait', ticks: 80 },
  )
  w.enqueue(b.id, { action: 'walk', to: { x: hall.wall - 1, z: 3 } })
  w.advance(35)
  assert.deepEqual(a.gaze, { yaw: 0.91, pitch: 0.44 })
  assert.equal(a.active?.command.action, 'wait')
  assert.equal(b.active, null)
  assert(!w.enqueue(a.id, { action: 'walk', to: { x: NaN, z: 0 } }))
  assert.equal(a.active?.command.action, 'wait')
})

test('two simultaneous reaches have one owner across JSON restores on either side of contact', () => {
  const w = new World(opposite())
  w.enqueue('b', reach)
  w.enqueue('a', reach)
  w.advance(contactTick - 1)
  const before = reopen(w)
  assert.equal(transfers(w).length, 0)
  w.step()
  assert.equal(transfers(w).length, 1)
  assert.deepEqual(failures(w), ['miss'])
  assert.deepEqual(w.state.items[0].location, { owner: 'a', hand: 'right' })
  const after = reopen(w)
  w.advance(exchangeTicks)
  before.advance(exchangeTicks + 1)
  after.advance(exchangeTicks)
  for (const replay of [before, after, reopen(after)]) {
    assert.deepEqual(replay.save(), w.save())
    assert.deepEqual(
      transfers(replay).map((e) => e.tick),
      [contactTick],
    )
  }
})

test('cancellation, occupancy, mass, span, support and range are checked at contact', () => {
  for (const when of [contactTick - 1, contactTick]) {
    const w = new World(opposite())
    w.enqueue('a', reach)
    w.advance(when)
    w.cancel('a')
    w.advance(exchangeTicks)
    assert.equal(transfers(w).length, Number(when === contactTick))
  }
  for (const change of [{ kg: 5 }, { grip: 0.15 }]) {
    const setup = opposite()
    Object.assign(setup.items[0], change)
    const w = new World(setup)
    w.enqueue('a', reach)
    w.advance(exchangeTicks)
    assert.deepEqual(failures(w), ['grip'])
    assert.equal(transfers(w).length, 0)
  }
  const w = new World(opposite())
  for (const c of [
    reach,
    reach,
    { ...reach, action: 'place', at: { ...aim, y: 1.22 } },
    { ...reach, hand: 'left', at: { ...aim, x: 2 } },
  ] as Command[]) {
    w.enqueue('a', c)
    w.advance(exchangeTicks)
  }
  assert.deepEqual(failures(w), ['occupied', 'no support', 'out of reach'])
  assert.equal(transfers(w).length, 1)
})

test('a rigid bridge limits lid travel by geometry alone and can be moved clear', () => {
  for (const [label, color] of [
    ['ruler', 0xb9aa84],
    ['lacquer strip', 0x761e17],
  ] as const) {
    const { setup } = storage(gallery)
    const c = setup.cases[0]
    c.angle = Math.PI / 2
    setup.people = [{ id: 'a', x: c.x - 0.123, z: c.z + 0.48, yaw: Math.PI }]
    const bridge = {
      ...gallery.object,
      id: label,
      label,
      color,
      width: 0.52,
      height: 0.045,
      depth: 0.052,
      location: { owner: 'a', hand: 'right' as const },
    }
    setup.items = [bridge]
    const across = { x: c.x, y: top(c), z: c.z }
    const edge = { x: -0.11, y: 0, z: c.depth }
    const close: Command = { action: 'close', hand: 'left', at: lidPoint(c, edge) }
    const w = new World(setup)
    w.enqueue('a', { action: 'place', hand: 'right', at: across }, close)
    w.advance(2 * exchangeTicks)
    assert.equal(transfers(w).length, 1)
    assert.deepEqual(failures(w), ['obstruction'])
    const expected = Math.atan2(bridge.height, (c.depth - bridge.depth) / 2)
    assert(Math.abs(w.state.cases[0].angle - expected) < 1e-8)
    const again = reopen(w)
    again.enqueue(
      'a',
      { ...reach, at: { ...across, x: c.x + 0.235 } },
      {
        ...close,
        at: lidPoint(again.state.cases[0], edge),
      },
    )
    again.advance(2 * exchangeTicks)
    assert.equal(transfers(again).length, 2)
    assert.equal(again.state.cases[0].angle, 0)
  }
})

test('an unsupported step stops the queue without undoing a grasp or fabricating an effect', () => {
  const w = new World(opposite())
  w.enqueue(
    'a',
    reach,
    { action: 'unsupported', capability: 'engrave' },
    { action: 'bow', lowerEyes: false },
  )
  w.advance(exchangeTicks + 1)
  assert.equal(w.events.at(-1)?.kind, 'gap')
  assert.deepEqual(failures(w), [])
  assert.deepEqual(w.body('a').queue, [])
  assert.equal(w.body('a').last, 'grasp')
  assert(held(w.state, w.body('a'), 'right'))
  assert(w.enqueue('a', { action: 'wait', ticks: 10 }))
})

const offer: Command = { action: 'offer', hand: 'right', at: { ...aim, y: 1.15 } }
const accept: Command = { action: 'accept', hand: 'right', at: offer.at }
const answer: Command = {
  action: 'speak',
  voice: { text: 'Good morning.', volume: 'normal' },
  ticks: 100,
}
function delivery() {
  const setup = opposite()
  setup.items[0].location = { owner: 'a', hand: 'right' }
  setup.tables = []
  const w = new World(setup)
  w.enqueue('a', offer)
  return w
}
test('an offer needs voluntary contact and resuming after a greeting cannot duplicate it', () => {
  const unattended = delivery()
  unattended.advance(2 * exchangeTicks)
  assert.equal(transfers(unattended).length, 0)
  for (const age of [contactTick - 1, contactTick]) {
    const w = delivery()
    w.enqueue('b', { action: 'wait', ticks: 12 }, accept)
    w.advance(12 + age)
    const ticket = w.ticket('b')
    assert(w.interrupt('b', 'greeting'))
    assert(!w.reply(ticket, reach))
    assert(!w.reply({ ...w.ticket('b'), life: 0 }, answer))
    assert.equal(w.body('b').paused?.last, age === contactTick ? 'grasp' : null)
    w.enqueue('b', answer)
    w.advance(10)
    const saved = reopen(w)
    for (const replay of [w, saved]) {
      replay.advance(90)
      assert(replay.resume('b'))
      replay.advance(200)
      assert.deepEqual(replay.state.items[0].location, { owner: 'b', hand: 'right' })
      assert.equal(transfers(replay).length, 1)
      assert.deepEqual(failures(replay), [])
      assert.equal(replay.events.filter((e) => e.kind === 'voice').length, 1)
    }
    assert.deepEqual(saved.save(), w.save())
  }
})
test('resuming after the recipient walked away during speech never tracks or forces a transfer', () => {
  const w = delivery()
  w.advance(contactTick - 1)
  assert(w.interrupt('a', 'greeting'))
  w.enqueue('a', answer)
  w.enqueue('b', { action: 'walk', to: { x: 1.5, z: -0.51 } })
  w.advance(100)
  assert(w.body('b').x > 1)
  assert(w.resume('a'))
  w.enqueue('b', accept)
  w.advance(2 * exchangeTicks)
  assert.deepEqual(failures(w), ['out of reach'])
  assert.equal(transfers(w).length, 0)
  assert(!w.resume('a'))
})

test('a moving hinge can be paused, restored and resumed without a silent reset', () => {
  const { setup, handle } = storage(gallery)
  setup.people = [{ id: 'a', x: handle.x, z: handle.z + 0.37, yaw: Math.PI }]
  const w = new World(setup)
  w.enqueue('a', { action: 'open', hand: 'left', at: handle })
  w.advance(contactTick + 15)
  const halfway = w.state.cases[0].angle
  assert(halfway > 0 && halfway < Math.PI / 2)
  assert(w.interrupt('a', 'wait'))
  w.advance(80)
  assert.equal(w.state.cases[0].angle, halfway)
  const again = reopen(w)
  assert(again.resume('a'))
  again.advance(exchangeTicks)
  assert.equal(again.state.cases[0].angle, Math.PI / 2)
  assert.equal(again.events.filter((e) => e.kind === 'noise').length, 1)
})

test('a closed sliding panel stops a walk and a reach, an open one permits passage', () => {
  const setup = opposite()
  setup.people = [{ id: 'a', x: 0, z: 0.45, yaw: Math.PI }]
  setup.tables = []
  setup.items = []
  setup.panels = [{ ...aim, y: 0, width: 1.1, height: 2.1, depth: 0.04, open: false, loss: 26 }]
  const w = new World(setup)
  const walk: Command = { action: 'walk', to: { x: 0, z: -1 } }
  w.enqueue('a', { ...reach, at: { x: 0, z: -0.08, y: 1.25 } })
  w.advance(exchangeTicks)
  w.enqueue('a', walk)
  w.advance(120)
  assert.deepEqual(failures(w), ['blocked motion', 'blocked path'])
  assert(w.body('a').z > 0.32)
  w.enqueue('a', { action: 'open', hand: 'right', at: aim }, walk)
  w.advance(360)
  assert.equal(w.body('a').z, -1)
})

test('after opening, the old point cannot close the lid through empty space', () => {
  const { setup, handle } = storage(gallery)
  setup.people = [{ id: 'a', x: handle.x, z: handle.z + 0.37, yaw: Math.PI }]
  const w = new World(setup)
  w.enqueue(
    'a',
    { action: 'open', hand: 'left', at: handle },
    { action: 'close', hand: 'left', at: handle },
  )
  w.advance(exchangeTicks * 2)
  assert.deepEqual(failures(w), ['miss'])
  assert.equal(w.state.cases[0].angle, Math.PI / 2)
})
