import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distance } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'
import { hear } from '../src/world/acoustics.ts'
import { blocksStep } from '../src/world/geometry.ts'
import { furnishHalls, type Pavilion } from '../src/content/pavilion.ts'
import { court, cast, palacePlaces } from '../src/day/room.ts'
import { Rounds } from '../src/day/rounds.ts'

test('both new landmarks can be reached from every other place and vice versa', () => {
  const { setup } = court(cast.slice(0, 1), true, true, true, true)
  for (const [a, p] of Object.entries(palacePlaces))
    for (const [b, q] of Object.entries(palacePlaces)) {
      if (a === b || (!a.startsWith('North hall') && !b.startsWith('North hall'))) continue
      const w = new World({ ...setup, people: [{ id: 'x', ...p }] })
      w.enqueue('x', { action: 'walk', to: q })
      w.advance(1900)
      assert.ok(distance(w.body('x'), q) < 0.001, a + ' to ' + b)
    }
  const day = new Rounds()
  for (let tick = 0; tick < 700; tick++) day.step()
  assert.ok(distance(day.world.state.people[4], palacePlaces['North hall']) < 0.01)
  for (let tick = 700; tick < 875; tick++) day.step()
  assert.equal(day.world.state.people[4].support?.height, 0.45)
  for (let tick = 875; tick < 1300; tick++) day.step()
  assert.equal(day.world.state.people[4].support, undefined)
  assert.equal(court().setup.canopies, undefined, 'legacy recording')
})

const floor = { left: 10, right: 30, near: -10, far: -30 }
const bare = { floor, tables: [], cases: [], items: [], panels: [] }
test('a rotated entrance admits a person and words only after a reachable leaf moves', () => {
  for (const [index, facing] of (['south', 'east', 'north', 'west'] as const).entries()) {
    const yaw = (index * Math.PI) / 2
    const x = 20,
      z = -20,
      c = Math.round(Math.cos(yaw)),
      d = Math.round(Math.sin(yaw))
    const point = (u: number, v: number) => ({ x: x + c * u + d * v, z: z + c * v - d * u })
    const inside = point(0.5, -1.5)
    const hall = furnishHalls(bare, [{ x, z, bays: 3, facing, closed: true }])
    assert.equal(hall.panels.filter((p) => p.rail).length, 2)
    const person = { id: 'operator', yaw: yaw + Math.PI, ...point(0.65, 0.545) }
    const w = new World({ ...hall, people: [person] })
    const p = w.body(person.id)
    const check = (open: boolean) => {
      assert.equal(blocksStep(w.state, p, inside), !open, facing)
      const signal = hear(w.state, p, {
        tick: w.state.tick,
        kind: 'voice',
        actor: 'visitor',
        voice: { volume: 'normal', text: 'Here' },
        at: { ...inside, y: 1.55 },
      })
      assert.equal(signal?.words, open ? 'Here' : undefined)
    }
    check(false)
    const move = (action: 'open' | 'close', u: number) => {
      w.enqueue(p.id, { action, hand: 'left', at: { ...point(u, 0.16), y: 1.235 } })
      w.advance(210)
      assert.deepEqual(
        w.events.filter((e) => e.kind === 'fail'),
        [],
        facing,
      )
    }
    move('open', 0.03)
    check(true)
    move('close', 1.02)
    check(false)
    move('open', 0.03)
    w.enqueue(p.id, { action: 'walk', to: inside })
    w.advance(180)
    assert.ok(distance(p, inside) < 0.001, facing)
  }
  assert.deepEqual(bare.panels, [])
})
test('a setting can place multiple pavilions with independent rails and different spans', () => {
  const a: Pavilion = { x: 20, z: -22, bays: 7, facing: 'south' }
  const b: Pavilion = { x: 20, z: -16, bays: 3, facing: 'north', closed: true }
  const room = furnishHalls(bare, [a, b])
  assert.equal(room.canopies?.length, 2)
  assert.equal(room.panels.filter((p) => p.finish === 'column').length, 12)
  assert.doesNotThrow(() => new World({ ...room, people: [{ id: 'x', x: 20, z: -19, yaw: 0 }] }))
  for (const bad of [{ x: Infinity }, { bays: 4 }, { facing: 'constructor' }, { closed: 1 }])
    assert.throws(() => furnishHalls(bare, [{ ...a, ...bad } as Pavilion]), /Invalid pavilion/)
})
