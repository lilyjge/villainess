import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { ongoing, Pending, type Volition } from '../src/agent/pending.ts'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { Watch } from '../src/perception/watch.ts'
import { begin } from '../src/review.ts'
import { contactTick, exchangeTicks, hz } from '../src/world/types.ts'
import { World } from '../src/world/world.ts'
import { inFront, bearingTo } from '../src/world/geometry.ts'
import { orderOf, type Move } from '../src/world/sequence.ts'

const id = 'reader'
const reach = (load = paper): Move => ({
  action: 'reach',
  hand: 'right',
  at: { x: 0, y: 1.06 + load.height, z: 0 },
})
const place: Move = { action: 'place', hand: 'right', at: { x: 0.12, y: 1.06, z: 0 } }
const wait: Move = { action: 'wait', ticks: hz }
const load = { owner: id, hand: 'right' }
const transfers = (w: World) => w.events.filter((e) => e.kind === 'transfer').map((e) => e.tick)

for (const prop of [stone, paper]) {
  test(
    'a grouped grasp and release of ' +
      prop.label +
      ' replays from mid contact and respects stop time',
    () => {
      const w = new World(desktop(prop))
      assert(w.sequence(id, [reach(prop), place]))
      const p = w.body(id)
      w.advance(contactTick)
      assert.deepEqual(w.state.items[0].location, load)
      const copy = new World(w.save())
      w.advance(exchangeTicks - contactTick)
      assert.equal(orderOf(p)?.index, 2)
      w.advance(contactTick)
      assert.deepEqual(transfers(w), [contactTick, exchangeTicks + contactTick])
      copy.advance(exchangeTicks)
      assert.deepEqual(copy.save(), w.save())
      for (const t of [-1, 0]) {
        const r = new World(desktop(prop))
        assert(r.sequence(id, [reach(prop), place]))
        r.advance(exchangeTicks + contactTick + t)
        r.cancel(id)
        r.advance(2 * hz)
        assert.equal(transfers(r).length, t === 0 ? 2 : 1)
        if (t < 0) assert.deepEqual(r.state.items[0].location, load)
      }
    },
  )
  test('pausing ' + prop.label + ' avoids regrasp and resumes unfinished movement only', () => {
    for (const t of [
      contactTick - 1,
      contactTick,
      exchangeTicks,
      exchangeTicks + 1,
      exchangeTicks + contactTick - 1,
    ]) {
      const w = new World(desktop(prop))
      assert(w.sequence(id, [reach(prop), place, wait]))
      const p = w.body(id)
      w.advance(t)
      const token = ongoing(p)
      assert(w.interrupt(id, 'A sound.'))
      assert.equal(ongoing(p), null)
      w.advance(10)
      assert(w.resume(id))
      w.step()
      assert.equal(ongoing(p), token)
      assert.equal(orderOf(p)?.index, t < contactTick ? 1 : 2)
      w.advance(7 * hz)
      assert.equal(transfers(w).length, 2)
      assert(!p.active && !p.queue.length)
    }
  })
}
test('invalid geometry rejected before beginning, failure after contact keeps the load and drops later work', () => {
  for (const second of [
    { ...place, at: { x: 9, y: 1.01, z: 9 } },
    { action: 'unsupported' as const, capability: 'weigh in palm' },
  ]) {
    const w = new World(desktop())
    const before = w.save()
    for (const steps of [
      [wait],
      [wait, wait, wait, wait],
      [wait, { action: 'turn', by: NaN }],
      [wait, { action: 'walk', offset: [0, 0, Infinity] }],
      [wait, { action: 'slide', at: place.at, hand: 'left', shift: [0.37, 0] }],
    ] as Move[][]) {
      assert(!w.sequence(id, steps))
      assert.deepEqual(w.save(), before)
    }
    assert(w.sequence(id, [reach(), second, wait]))
    w.advance(6 * hz)
    assert.deepEqual(w.state.items[0].location, load)
    assert.deepEqual(transfers(w), [contactTick])
    assert.deepEqual(
      w.events.filter((e) => e.kind === 'start').map((e) => e.command.action),
      ['reach', second.action],
    )
    assert(w.events.some((e) => e.kind === (second.action === 'unsupported' ? 'gap' : 'fail')))
  }
})
test('an intervening hand can move a seen item before step two', () => {
  const w = new World(desktop())
  assert(w.sequence(id, [wait, reach(), place]))
  assert(w.enqueue('neighbour', reach()))
  w.advance(6 * hz)
  assert.deepEqual(w.state.items[0].location, { owner: 'neighbour', hand: 'right' })
  assert(w.events.some((e) => e.actor === id && e.kind === 'fail' && e.why === 'miss'))
  assert.deepEqual(transfers(w), [contactTick])
})
test('travel, gaze and relative gestures use the pose reached by the previous step', () => {
  const w = new World(desktop())
  const p = w.body(id)
  const aim = { x: -1.45, y: 1.1, z: 0.42 }
  const initial = { ...p }
  assert(
    w.sequence(id, [
      { action: 'turn', by: Math.PI / 2 },
      { action: 'walk', offset: [0, 0, 0.75] },
      { action: 'look', toward: aim },
    ]),
  )
  w.advance(9 * hz)
  const starts = w.events.filter((e) => e.kind === 'start').map((e) => e.command)
  assert.deepEqual(
    starts.map((s) => s.action),
    ['turn', 'walk', 'look'],
  )
  assert(Math.abs(p.x - (initial.x - 0.75)) < 0.015)
  assert.deepEqual(starts[2], { action: 'look', gaze: bearingTo(p, aim) })
  for (const command of [
    { action: 'offer', hand: 'right', offset: [0, 1, 0.45], holdTicks: 90 },
    { action: 'slide', hand: 'right', at: aim, shift: [0, 0.12] },
  ] as Move[]) {
    const base = new World(desktop())
    assert(base.sequence(id, [{ action: 'turn', by: Math.PI / 2 }, command]))
    for (let t = 0; t < 3 * hz && base.body(id).active?.order?.index !== 2; t++) base.step()
    const now = base.body(id)
    const c = now.active?.command
    if (c?.action === 'offer') assert.deepEqual(c.at, inFront(now, 0, 1, 0.45))
    else {
      assert(c?.action === 'slide')
      assert(Math.abs(c.delta.x + 0.12) < 0.001)
    }
  }
})

type Reply = Volition['action']
function setup() {
  const projections = new Projections()
  const camera = new PerspectiveCamera()
  camera.projectionMatrixInverse.identity()
  camera.matrixWorld.makeTranslation(0, 1.065, 0)
  const run = begin(
    { title: 'Desk', setup: desktop() },
    (s, p, n) => {
      projections.record(p.id, n, s.tick, camera, 1, 1, new Uint8Array([128, 0, 0, 0]))
      return { width: 1, height: 1, luma: [n], png: 'data:image/png;base64,AA==' }
    },
    () => {},
  )
  const pending = new Pending(run, projections, id, true)
  const { world } = run
  const person = world.body(id)
  function open(changeHands = false) {
    run.channel(id).inspect = true
    if (world.state.tick) run.advance(10)
    const packet = run.input(id)!
    packet.actions = [...packet.actions, 'sequence', ...(changeHands ? ['switch'] : [])]
    const serial = pending.begin(packet)
    return (action: Reply) => {
      const outcome = pending.finish(serial, { action, speech: null })
      assert.equal(outcome.status, 'finished')
      return outcome.motion
    }
  }
  return { open, run, world, person }
}

const plan: Reply = {
  action: 'sequence',
  sequence: [
    { action: 'reach', hand: 'right', frame: 1, uv: [0.5, 0.5] },
    { action: 'wait' },
    { action: 'bow', lowerEyes: true },
  ],
}
test('a change requires the capability in this packet, alone or as a later step', () => {
  const change = { action: 'switch', fromHand: 'right' } as const
  for (const grouped of [false, true]) {
    for (const bad of [undefined, { frame: 1, uv: [0.5, 0.5] }, { fromHand: 'north' }, {}]) {
      const { world, open } = setup()
      const motion = { ...change, ...bad }
      const action = (
        grouped ? { action: 'sequence', sequence: [{ action: 'wait' }, motion] } : motion
      ) as Reply
      const ok = bad && !Object.keys(bad).length
      assert.equal(open(!!bad)(action), ok ? 'issued' : 'rejected')
      const commands = world.body(id).queue
      assert.equal(commands.length, ok ? (grouped ? 2 : 1) : 0)
      if (ok) {
        const last = commands.at(-1)!
        assert(last.action === 'switch')
        assert.equal(last.hand, 'right')
        assert(!('frame' in last))
      }
    }
  }
})

test('a delayed stop belongs to a sequence through its next step, never to anything later', () => {
  for (const replace of [false, true]) {
    const { open, run, world, person } = setup()
    assert.equal(open()(plan), 'issued')
    run.advance(20)
    const activity = ongoing(person)!
    const stop = open()
    run.advance(exchangeTicks)
    assert.equal(person.active?.command.action, 'wait')
    assert.equal(ongoing(person), activity)
    // The opening stays frozen while inference is pending.
    assert.deepEqual(run.input(id)?.self.step, { index: 1, total: 3 })
    if (replace) {
      world.cancel(id)
      assert(world.sequence(id, [wait, wait]))
      run.step()
      assert.notEqual(ongoing(person), activity)
    }
    assert.equal(stop({ action: 'stop', activity }), replace ? 'obsolete' : 'issued')
    assert.equal(person.queue.length, replace ? 1 : 0)
    assert.deepEqual(world.state.items[0].location, load)
    run.advance(5 * hz)
    assert(!world.events.some((e) => e.kind === 'start' && e.command.action === 'bow'))
  }
})
test('the empty tick between parts does not request a decision', () => {
  const { run, world } = setup()
  const c = run.channel(id)
  c.attention = new Watch(run.input(id)!.self, c.sight!, () => null)
  const brief: Move = { action: 'wait', ticks: 30 }
  world.sequence(id, [brief, brief, brief])
  run.advance(89)
  assert.equal(run.input(id)?.tick, 0)
  run.step()
  assert.deepEqual(run.input(id)?.triggers, ['progress'])
  assert.equal(run.input(id)?.tick, 90)
})

test('new private samples show present progress without the simulator order id', () => {
  const { open, run } = setup()
  assert.equal(open()(plan), 'issued')
  run.advance(exchangeTicks + 1)
  run.channel(id).inspect = true
  run.advance(10)
  assert.deepEqual(run.input(id)?.self.step, { index: 2, total: 3 })
})

test('an unleased later aim and independent gaze preserve the queue, a new primary movement replaces it', () => {
  const { open, run, world, person } = setup()
  assert.equal(open()(plan), 'issued')
  run.advance(10)
  const token = ongoing(person)
  assert.equal(
    open()({
      action: 'sequence',
      sequence: [{ action: 'wait' }, { action: 'place', frame: 100, hand: 'right', uv: [0, 1] }],
    }),
    'rejected',
  )
  assert.equal(open()({ action: 'look', yaw: 5, pitch: 0 }), 'issued')
  assert.equal(person.queue.length, 2)
  assert.equal(ongoing(person), token)
  assert.equal(
    open()({ action: 'sequence', sequence: [{ action: 'wait' }, { action: 'turn', degrees: 10 }] }),
    'issued',
  )
  assert.notEqual(ongoing(person), token)
  assert.deepEqual(
    person.queue.map((c) => c.action),
    ['wait', 'turn'],
  )
  run.advance(7 * hz)
  assert.deepEqual(transfers(world), [])
})
