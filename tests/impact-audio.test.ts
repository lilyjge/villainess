import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { hear, type Noise } from '../src/world/acoustics.ts'
import { cast } from '../src/day/room.ts'
import { Rounds } from '../src/day/rounds.ts'
import { Practice } from '../src/day/practice.ts'
import { Replay } from '../src/day/tape.ts'
import { delay, listen, render, rate } from '../src/day/sound.ts'
import type { Event, State } from '../src/world/types.ts'

function place() {
  return new World({
    floor: { left: -10, right: 10, far: -10, near: 10 },
    panels: [],
    items: [],
    tables: [],
    cases: [],
    people: [{ id: 'ear', x: 0, z: 0, yaw: 0 }],
  }).state
}
const knock: Noise = {
  actor: '',
  tick: 173,
  kind: 'noise',
  sound: 'knock',
  at: { x: 2, y: 1.55, z: 0 },
}
const energy = (a: Float32Array) => a.reduce((n, x) => n + x * x, 0)

test('distance, ear orientation and obstruction affect mechanical sound at the selected seat', () => {
  const s = place(),
    p = s.people[0]
  const a = listen(s, p, knock)!
  const b = listen(s, p, { ...knock, at: { ...knock.at, x: 4 } })!
  assert.ok(Math.abs(a.level - b.level - 6.0206) < 0.001)
  assert.equal(delay(b), 2 * delay(a))
  const [left, right] = render(a)
  assert.ok(energy(left) > energy(right))
  assert.ok(energy(render(b)[0]) < energy(left))
  assert.deepEqual(render(a), [left, right])
  p.yaw = Math.PI
  const q = listen(s, p, knock)!
  assert.equal(q.pan, 1)
  const [turnedLeft, turnedRight] = render(q)
  assert.ok(energy(turnedRight) > energy(turnedLeft))
  s.panels.push({ x: 1, y: 0, z: 0, height: 2.5, width: 0.03, depth: 3, loss: 10 })
  const blocked = listen(s, p, knock)!
  assert.equal(blocked.barrier, 10)
  assert(energy(render(blocked)[1]) < energy(turnedRight))
  s.panels[0].loss = 50
  assert.equal(listen(s, p, knock), undefined)
  assert.equal(hear(s, p, knock), null)
})

test('mechanical transients decay, stay bounded, and never include speech or identifiers', () => {
  const s = place()
  for (const sound of ['knock', 'step', 'slide'] as const) {
    const pulse = listen(s, s.people[0], { ...knock, sound, actor: 'ear', level: 77 })!
    if (sound === 'step') assert.equal(pulse.pan, 0)
    assert.deepEqual(Object.keys(pulse).sort(), [
      'barrier',
      'behind',
      'brightness',
      'drive',
      'level',
      'pan',
      'range',
      'sound',
      'tick',
    ])
    for (const a of render(pulse)) {
      assert.equal(a[0], 0)
      assert.ok(Math.abs(a.at(-1)!) < 1e-7)
      assert(a.length < 0.8 * rate && energy(a) > 0)
      assert(Math.max(...a.map(Math.abs)) < 0.96)
      assert(energy(a.slice(-240)) < 0.0005 * energy(a))
    }
  }
})

test('the same collision at a different mass or speed changes timbre and drive', () => {
  const s = new Rounds(cast).world.state,
    p = s.people[0],
    item = s.items[0]
  const at = { x: p.x, y: 1, z: p.z + 1 }
  const impact = (kg: number, v: number) => {
    item.kg = kg
    const hit: Event = { ...knock, at, kind: 'impact', item: item.id, impulse: kg * v }
    return listen(s, p, { ...knock, at }, [hit])!
  }
  const light = impact(0.1, 1),
    heavy = impact(2, 1),
    fast = impact(2, 3)
  assert.ok(light.brightness > heavy.brightness)
  assert.equal(light.drive, heavy.drive)
  assert.ok(fast.drive > heavy.drive)
  assert.equal(fast.brightness, heavy.brightness)
  assert.ok(energy(render(fast)[0]) > energy(render(heavy)[0]))
  const step = () => listen(s, p, { ...knock, sound: 'step', actor: p.id, at })!
  p.velocity = { x: 0, z: 0.2 }
  const slow = step()
  p.velocity = { x: 1.2, z: 0 }
  assert.ok(step().drive > slow.drive)
})

test('listening across authoritative boundaries reproduces each contact once without changing playback', () => {
  const run = new Rounds(cast),
    p = new Practice(run)
  const expected: Noise[] = [],
    heard: Noise[] = []
  const keep = (s: State, events: Event[], output: Noise[]) => {
    for (let n = events.length - 1; n >= 0 && events[n].tick === s.tick; n--) {
      const event = events[n]
      if (event.kind === 'noise') output.push(event)
    }
  }
  for (let tick = 0; tick < 1150; tick++) {
    p.step()
    keep(run.world.state, run.world.events, expected)
  }
  const tape = p.log.export(cast)
  const silent = new Replay(tape),
    monitor = new Replay(tape)
  for (let t = 0; t <= monitor.end; t += 23) {
    const at = monitor.playTo(t, (s, e) => keep(s, e, heard))
    assert.deepEqual(at, silent.at(t))
  }
  assert(expected.length > 50)
  assert.deepEqual(heard, expected)
  const listener = (s: State, e: Event[]) => keep(s, e, heard)
  monitor.playTo(0, listener)
  monitor.at(300)
  monitor.playTo(300, listener)
  assert.deepEqual(heard, expected)
  monitor.playTo(550, listener)
  assert.deepEqual(
    heard.slice(expected.length),
    expected.filter((e) => e.tick > 300 && e.tick <= 550),
  )
})
