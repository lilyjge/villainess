import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { seatTicks, torso } from '../src/world/posture.ts'
import { approach } from '../src/world/contact.ts'
import { bearingTo, spaceFree } from '../src/world/geometry.ts'
import { hear } from '../src/world/acoustics.ts'
import { Sensors } from '../src/perception/sensors.ts'
import type { Setup, Command, Item } from '../src/world/types.ts'

function room(): Setup {
  return {
    floor: { left: -4, right: 4, far: -4, near: 4 },
    tables: [{ x: 0, z: -0.616, y: 0, width: 1.6, depth: 0.48, height: 0.45 }],
    cases: [],
    panels: [],
    items: [],
    people: [{ id: 'a', x: 0, z: 0, yaw: 0 }],
  }
}
const sit = { action: 'sit', at: { x: 0, y: 0.45, z: -0.6 } } satisfies Command
const obstruction: Item = {
  id: 'block',
  label: 'Blue block',
  kg: 0.05,
  grip: 0.04,
  width: 0.1,
  depth: 0.08,
  height: 0.06,
  color: 5,
  location: { at: { ...sit.at } },
}
const atRest = (w: World) => !w.state.people.some((p) => p.active || p.queue.length)
function finish(w: World) {
  const start = w.state.tick
  while (!atRest(w) && w.state.tick - start < 600) w.step()
  assert.ok(atRest(w))
}
test('a perch requires height, bearing area, clear load path and real top contact', () => {
  for (const [w, d, h] of [
    [0.42, 0.48, 0.45],
    [0.66, 0.31, 0.45],
    [0.66, 0.48, 0.65],
    [0.66, 0.48, 0.37],
  ]) {
    const setup = room()
    Object.assign(setup.tables[0], { width: w, depth: d, height: h })
    const world = new World(setup)
    world.enqueue('a', { action: 'sit', at: { ...sit.at, y: h } })
    finish(world)
    assert.equal(world.body('a').support, undefined)
  }
  for (const reason of ['occupied', 'no support', 'blocked motion', 'out of reach']) {
    const setup = room()
    if (reason === 'occupied') setup.items = [obstruction]
    if (reason === 'out of reach') setup.people[0].z = 2.1
    if (reason === 'blocked motion') {
      setup.people[0].z = 1.5
      setup.panels = [{ x: 0, y: 0, z: 0.67, width: 1, depth: 0.08, height: 1.9, loss: 6 }]
    }
    const world = new World(setup)
    world.enqueue('a', {
      action: 'sit',
      at: { ...sit.at, y: reason === 'no support' ? 0.42 : 0.45 },
    })
    finish(world)
    const failure = world.events.find((e) => e.kind === 'fail')
    assert.equal(failure?.why, reason)
    assert.ok(!world.body('a').support)
  }
  const world = new World(room())
  assert.equal(world.enqueue('a', { action: 'sit', at: { ...sit.at, z: NaN } }), false)
})
test('one clock lowers, saves, rises and then resumes walking from planted feet', () => {
  const w = new World(room())
  const p = w.body('a')
  const sensors = new Sensors(() => ({ width: 1, height: 1, png: 'fixture', luma: [1] }))
  const sense = () => sensors.sample(w.state, p, []).find((o) => o.sense === 'body')
  w.enqueue('a', sit)
  w.advance(43)
  assert.equal(sense()?.posture, 'lowering')
  const snapshot = w.save()
  const copy = new World(snapshot)
  w.advance(seatTicks - 43)
  assert.equal(sense()?.posture, 'seated')
  assert.equal(p.support?.descent, seatTicks)
  assert.equal(p.last, 'contact')
  assert.equal(p.active, null)
  assert.ok(torso(p, 1.596).y < 1.2)
  assert.ok(bearingTo(p, { x: 0, y: 1.5, z: 1 }).pitch < 0)
  copy.advance(seatTicks - 43)
  assert.deepEqual(w.save(), copy.save())
  snapshot.state.people[0].support!.surface = 32
  assert.throws(() => new World(snapshot), /body support/)
  assert.ok(!spaceFree(w.state, { ...obstruction, ...sit.at }, obstruction))
  w.enqueue('a', { action: 'walk', to: { x: 0, z: 1 } })
  w.advance(31)
  assert.equal(sense()?.posture, 'rising')
  assert.equal(p.z, 0)
  finish(w)
  assert.ok(!p.support)
  assert.equal(p.z, 1)
  assert.deepEqual(
    w.events.filter((e) => e.kind === 'start').map((e) => e.command.action),
    ['sit', 'stand', 'walk'],
  )
})
test('an interrupted descent or rise recovers, even without a new command', () => {
  for (const rising of [false, true]) {
    const w = new World(room()),
      p = w.body('a')
    w.enqueue('a', sit, { action: 'stand' })
    w.advance(34 + (rising ? seatTicks : 0))
    const h = torso(p, 1.55).y
    assert.ok(w.interrupt('a', 'voice'))
    w.step()
    assert.ok(Math.abs(h - torso(p, 1.55).y) < 0.015)
    w.advance(100)
    assert.ok(!p.support && !p.active && p.paused)
    assert.ok(w.resume('a'))
    finish(w)
    assert.ok(!p.support)
    assert.equal(w.events.filter((e) => e.kind === 'fail').length, 0)
  }
})
test('another footprint can be used after a walk and a quarter turn, from either side', () => {
  for (const sign of [-1, 1]) {
    const setup = room()
    setup.tables = [{ x: 0, y: 0.08, z: 0, width: 0.53, depth: 0.94, height: 0.41 }]
    setup.people = [{ id: 'a', x: 1.67 * sign, z: 0.4, yaw: 0 }]
    const w = new World(setup),
      p = w.body('a')
    w.enqueue('a', { action: 'sit', at: { x: 0.11 * sign, y: 0.49, z: 0 } })
    finish(w)
    assert.equal(p.support?.height, 0.49)
    assert.ok(Math.abs(p.x * sign - 0.641) < 1e-6)
    assert.ok(Math.abs(p.yaw - (sign * Math.PI) / 2) < 1e-6)
    assert.doesNotThrow(() => new World(w.save()))
  }
})
test('side by side seating, close approaches, and occupied contact are resolved on arrival', () => {
  const setup = room()
  setup.people[0].x = -0.4
  setup.people.push({ id: 'b', x: 0.4, z: 0, yaw: 0 })
  const w = new World(setup)
  w.enqueue('a', { action: 'sit', at: { ...sit.at, x: -0.4 } })
  w.enqueue('b', { action: 'sit', at: { ...sit.at, x: 0.4 } })
  finish(w)
  assert.ok(w.body('a').support && w.body('b').support)
  assert.doesNotThrow(() => new World(w.save()))
  const walk = room()
  walk.people[0].z = 1.4
  const trial = new World(walk)
  trial.enqueue('a', sit)
  trial.advance(54)
  assert.ok(trial.body('a').z > 0.2)
  trial.state.items.push(structuredClone(obstruction))
  finish(trial)
  assert.ok(!trial.body('a').support)
  assert.ok(trial.events.some((e) => e.kind === 'fail' && e.why === 'occupied'))
})
test('a physical screen can intercept a seated voice and an arm cannot reach from the old shoulder', () => {
  const setup = room()
  setup.people.push({ id: 'b', x: 0, z: 1.8, yaw: Math.PI })
  setup.panels.push({ x: 0, y: 0, z: 0.85, height: 1.43, width: 1, depth: 0.09, loss: 30 })
  const w = new World(setup),
    p = w.body('a')
  const shoulder = { hand: 'right', at: { x: -0.123, z: 0.48, y: 1.35 } } as const
  assert.equal(approach(w.state, p, shoulder), null)
  function words(from: string, to: string) {
    w.say(from, { text: 'Here.', volume: 'normal' })
    return hear(w.state, w.body(to), w.events.at(-1)!)?.words
  }
  assert.equal(words('a', 'b'), 'Here.')
  w.enqueue('a', sit, { action: 'look', gaze: { yaw: 0.13, pitch: 0 } })
  finish(w)
  assert.equal(words('a', 'b'), undefined)
  assert.equal(words('b', 'a'), undefined)
  assert.equal(approach(w.state, p, shoulder), 'out of reach')
  assert.equal(approach(w.state, p, { ...shoulder, at: { x: -0.12, z: -0.13, y: 1.1 } }), null)
  assert.equal(p.support?.descent, seatTicks)
})
