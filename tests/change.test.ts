import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readTape, type Turn } from '../src/day/tape.ts'
import { recordRoutines } from '../src/day/capture.ts'
import { paper, stone } from '../src/content/reach.ts'
import { gallery } from '../src/content/storage.ts'
import { opposite } from '../src/world/change.ts'
import { carriedBox, handMass, held, overlaps } from '../src/world/geometry.ts'
import { World } from '../src/world/world.ts'
import { contactTick, exchangeTicks, type Hand, type Item, type Panel } from '../src/world/types.ts'
import room from './fixtures/carry.json' with { type: 'json' }

test('replay distinguishes a missing second load from a match or an unfinished attempt', () => {
  const fixture = recordRoutines(2)
  const prediction = {
    hand: 'right',
    expected: 'empty',
    felt: 'empty',
    comparison: 'unexpected',
    receiving: { hand: 'left', expected: 'loaded', felt: 'empty' },
  } as const
  const check = (patch: Partial<NonNullable<Turn['prediction']>>) =>
    readTape({
      ...fixture,
      turns: [
        {
          seat: 0,
          tick: 10,
          prediction: { ...prediction, ...patch },
          result: { status: 'finished' },
        },
      ],
    })
  check({})
  check({ comparison: 'pending' })
  check({ receiving: undefined, comparison: 'consistent' })
  assert.throws(() => check({ comparison: 'consistent' }), /Invalid turn/)
  assert.throws(() => check({ hand: 'left' }), /Invalid turn/)
  assert.throws(() => check({ expected: 'loaded' }), /Invalid turn/)
})

const shaft = {
  ...stone,
  height: 0.23,
  shape: 'cylinder' as const,
  anchor: { x: 0, y: 0.132, z: 0 },
  width: 0.014,
  depth: 0.014,
  grip: 0.02,
}
const change = { action: 'switch', hand: 'right' } as const
const floor = { left: -3, right: 3, far: -3, near: 3 }
function holding(
  item: Omit<Item, 'location'> = stone,
  hand: Hand = 'right',
  yaw = 0,
  panels: Panel[] = [],
) {
  return new World({
    floor,
    tables: [],
    cases: [],
    panels,
    items: [{ ...item, location: { owner: 'p', hand } }],
    people: [{ id: 'p', x: 0, z: 0, yaw }],
    carryLoads: true,
    interoception: true,
    followHand: true,
    eyeHead: true,
  })
}
const transfers = (w: World) => w.events.filter((e) => e.kind === 'transfer')
const failures = (w: World) => w.events.filter((e) => e.kind === 'fail').map((e) => e.why)

test('the second hand makes contact once and takes the pressure while the old hand lets go', () => {
  const w = holding({ ...stone, kg: 2.8 })
  const p = w.body('p')
  w.advance(2400)
  const work = p.work!.right
  assert.ok(work > 0.55)
  w.enqueue('p', change)
  w.advance(contactTick - 1)
  assert.equal(held(w.state, p, 'right')?.id, stone.id)
  assert.equal(held(w.state, p, 'left'), undefined)
  const before = carriedBox(w.state, w.state.items[0])!
  w.step()
  assert.equal(held(w.state, p, 'left')?.id, stone.id)
  assert.equal(held(w.state, p, 'right'), undefined)
  const after = carriedBox(w.state, w.state.items[0])!
  assert.ok(Math.hypot(before.x - after.x, before.y - after.y, before.z - after.z) < 1e-8)
  const onset = w.state.tick
  assert.deepEqual(
    w.events
      .filter((e) => e.kind === 'touch' && e.tick === onset)
      .map((e) => [e.touch.site, e.touch.direction, e.touch.strength]),
    [
      ['left hand', 'down', 1],
      ['right hand', 'against', 0],
    ],
  )
  w.advance(1800)
  assert.ok(p.work!.right < work && p.work!.left > 0.52)
  assert.equal(p.steady, undefined)
  assert.deepEqual(
    transfers(w).map((e) => e.tick),
    [onset],
  )
})

test('both hands can change back under different headings without a target name', () => {
  for (const item of [paper, stone, gallery.object, shaft])
    for (const hand of ['left', 'right'] as const) {
      for (let i = 0; i < 36; i++) {
        const w = holding(item, hand, (i * Math.PI) / 18)
        w.enqueue('p', { action: 'switch', hand }, { action: 'switch', hand: opposite(hand) })
        w.advance(exchangeTicks * 2)
        assert.deepEqual(failures(w), [])
        assert.deepEqual(
          transfers(w).map((e) => e.tick),
          [contactTick, exchangeTicks + contactTick],
        )
        assert.equal(held(w.state, w.body('p'), hand)?.id, item.id)
        assert.equal(w.body('p').steady, undefined)
      }
    }
})

test('stopping or resuming around the instant of contact cannot duplicate or undo a transfer', () => {
  for (const age of [1, 48, 72, 73, 74, 105, 134])
    for (const pause of [false, true]) {
      const w = holding()
      w.enqueue('p', change)
      w.advance(age)
      if (pause) {
        assert.ok(w.interrupt('p', 'a sound'))
        assert.equal(w.body('p').paused!.remaining.length, Number(age < contactTick))
        assert.ok(w.resume('p'))
      } else w.cancel('p')
      const restored = new World(JSON.parse(JSON.stringify(w.save())))
      for (const sim of [w, restored]) {
        sim.advance(180)
        const changed = pause || age >= contactTick
        assert.equal(transfers(sim).length, Number(changed))
        assert.equal(held(sim.state, sim.body('p'), changed ? 'left' : 'right')?.id, stone.id)
        assert.equal(sim.body('p').steady, undefined)
      }
      assert.deepEqual(restored.save(), w.save())
    }
})

test('a blocked approach leaves the original grip, a blocked withdrawal preserves the new one', () => {
  for (const x of [-0.121, 0.121]) {
    const panel = { x, y: 1.09, z: 0.366, height: 0.25, depth: 0.072, width: 0.01, loss: 0 }
    const w = holding(stone, 'right', 0, [panel])
    w.enqueue('p', change)
    const p = w.body('p')
    for (let i = 0; i < 170; i++) {
      w.step()
      const box = carriedBox(w.state, w.state.items[0])
      if (box) assert.ok(!overlaps(box, panel))
    }
    assert.deepEqual(failures(w), ['blocked motion'])
    assert.equal(held(w.state, p, x < 0 ? 'right' : 'left')?.id, stone.id)
    assert.equal(transfers(w).length, Number(x > 0))
    assert.equal(!!p.steady, x > 0)
    const next = new World(w.save())
    next.state.panels[0].open = true
    next.advance(20)
    assert.equal(next.body('p').steady, undefined)
    assert.equal(transfers(next).length, Number(x > 0))
  }
})

test('an empty hand, occupied receiving hand or insufficient grip cannot change ownership', () => {
  for (const why of ['occupied', 'empty hand', 'grip', 'out of reach']) {
    const w = holding()
    const p = w.body('p')
    if (why === 'occupied') w.state.items.push({ ...paper, location: { owner: 'p', hand: 'left' } })
    if (why === 'empty hand') w.state.items = []
    if (why === 'grip') p.span = 0.025
    if (why === 'out of reach') p.reach = 0.27
    const before = structuredClone(w.state.items)
    assert.ok(!w.enqueue('p', { action: 'switch', hand: 'middle' } as never))
    w.enqueue('p', change)
    w.advance(200)
    assert.deepEqual(failures(w), [why])
    assert.deepEqual(w.state.items, before)
    assert.equal(transfers(w).length, 0)
  }
})

test('the same three physical steps work with a loaded board and keep the sample on top', () => {
  const w = new World({ ...room.room, people: room.stations, carryLoads: true, leanReach: true })
  const p = w.body('a')
  const drop = { x: -0.12, y: 1.015, z: 0.086 }
  assert.ok(
    w.sequence('a', [
      { action: 'reach', at: { x: 0.09, y: 1.05, z: 0.13 }, hand: 'right' },
      change,
      { action: 'place', at: drop, hand: 'left' },
    ]),
  )
  for (let tick = 1; tick <= exchangeTicks * 3; tick++) {
    w.step()
    if (tick < contactTick || tick >= 2 * exchangeTicks + contactTick) continue
    const hand = tick < exchangeTicks + contactTick ? 'right' : 'left'
    const [board, child] = w.state.items.map((i) => carriedBox(w.state, i)!)
    assert.ok(Math.abs(handMass(w.state, p, hand) - 0.81) < 1e-8)
    assert.ok(
      Math.hypot(child.x - board.x, child.y - board.y - board.height, child.z - board.z) < 1e-8,
    )
    if (tick === exchangeTicks + contactTick) new World(w.save())
  }
  assert.deepEqual(failures(w), [])
  assert.deepEqual(w.state.items[0].location, { at: drop })
  assert.deepEqual(
    transfers(w)
      .filter((e) => e.via)
      .map((e) => e.tick),
    [73, 208, 343],
  )
})

test('restoring a change requires two reachable points on the same article and a single supported grip', () => {
  for (const tick of [1, 73, 122]) {
    const w = holding()
    w.enqueue('p', change)
    w.advance(tick)
    new World(w.save())
    for (const flaw of ['start', 'contact', 'other', 'position', 'owner']) {
      const save = w.save(),
        p = save.state.people[0],
        a = p.active!
      if (flaw === 'start') a.start = -500
      if (flaw === 'contact') a.committed = !a.committed
      if (flaw === 'other') a.change!.left.z += 0.2
      if (flaw === 'position') a.change!.right.x = NaN
      if (flaw === 'owner') delete p.steady
      assert.throws(() => new World(save), /Invalid/)
    }
  }
})

test('a sitter can bring an article over their own lap while the knees and trunk stay solid', () => {
  const w = new World({
    floor,
    tables: [{ x: 0, z: 0.616, width: 1.2, depth: 0.48, height: 0.44, y: 0 }],
    cases: [],
    panels: [],
    items: [{ ...stone, location: { owner: 'p', hand: 'right' } }],
    people: [{ id: 'p', x: 0, z: 0, yaw: 0 }],
    carryLoads: true,
  })
  const p = w.body('p')
  w.enqueue(
    'p',
    { action: 'sit', at: { x: 0, y: 0.44, z: 0.53 } },
    change,
    { action: 'switch', hand: 'left' },
    { action: 'stand' },
  )
  for (let t = 0; t < 600; t++) {
    w.step()
    if (p.steady) {
      assert.ok(p.support)
      const b = carriedBox(w.state, w.state.items[0])!
      assert.ok(b.y > p.support.height + 0.18)
      if (t % 10 === 0) new World(w.save())
      if (transfers(w).length === 1 && p.active?.committed && t % 10 === 1) {
        for (const fault of ['knee', 'trunk']) {
          const save = w.save()
          const at = save.state.people[0].steady!.left!
          if (fault === 'knee') at.y = 0.554
          else {
            at.x = p.x
            at.z = p.z + 0.54
          }
          assert.throws(() => new World(save), /Invalid/)
        }
      }
    }
  }
  assert.equal(transfers(w).length, 2)
  assert.equal(p.support, undefined)
  assert.deepEqual(failures(w), [])
})
