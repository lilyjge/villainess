import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { Pending } from '../src/agent/pending.ts'
import type { Decision } from '../src/agent/controller.ts'
import { desktop, paper, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { begin } from '../src/review.ts'
import { contactTick, hz } from '../src/world/types.ts'

function fixture(item = paper) {
  const depth = new Projections()
  const camera = new PerspectiveCamera()
  camera.projectionMatrixInverse.identity()
  // The centre of the recorded pixel lies on the surface at frame one.
  // Later views put that pixel somewhere else.
  const run = begin(
    { title: 'Two bodies', setup: desktop(item) },
    (s, p, n) => {
      camera.matrixWorld.makeTranslation(n === 1 ? 0 : 0.17, 1.06 + item.height, 0)
      depth.record(p.id, n, s.tick, camera, 1, 1, new Uint8Array([128, 0, 0, 0]))
      return { width: 1, height: 1, luma: [n], png: 'data:image/png;base64,AA==' }
    },
    () => {},
  )
  const [a, b] = run.world.state.people
  const pending = new Pending(run, depth, a.id)
  const packet = run.input(a.id)!
  return { depth, run, a, b, packet, pending }
}

const choice: Decision = {
  observation: 'A shape.',
  intention: 'Reach for it.',
  evidence: ['frame:1'],
  indication: 'none',
  speech: null,
  action: { action: 'reach', frame: 1, uv: [0.5, 0.5], hand: 'right' },
}

for (const object of [paper, stone])
  test(`a pending ${object.label} aim keeps only the original private point beyond three seconds`, () => {
    const { depth, run, a, b, packet, pending } = fixture(object)
    const serial = pending.begin(packet)
    assert.throws(() => pending.begin(packet), /already pending/)
    assert.throws(() => new Pending(run, depth, a.id).begin(packet), /already pending/)
    const other = new Pending(run, depth, b.id)
    other.begin(run.input(b.id)!)
    other.abort()
    assert.equal(pending.busy, true)
    assert.throws(() => pending.resolve(serial + 1, choice), /matching/)
    run.advance(4 * hz)
    assert.equal(depth.at(b.id, 1, [0.5, 0.5]), null)
    assert.equal(depth.at(a.id, 2, [0.5, 0.5]), null)
    assert.equal(depth.at(a.id, 1, [0.5, 0.5])?.x, 0)
    assert.deepEqual(pending.resolve(serial, choice), { accepted: true, stale: null })
    assert.equal(depth.at(a.id, 1, [0.5, 0.5]), null)
    assert.throws(() => pending.resolve(serial, choice), /matching/)
    run.advance(contactTick)
    assert.equal(run.world.events.filter((e) => e.kind === 'transfer').length, 1)
    assert.deepEqual(run.world.state.items[0].location, { owner: a.id, hand: 'right' })
  })

test('a moved object is not tracked or taken from its new holder', () => {
  const { run, b, packet, pending } = fixture()
  const serial = pending.begin(packet)
  run.world.enqueue(b.id, { action: 'reach', hand: 'right', at: { x: 0, y: 1.065, z: 0 } })
  run.advance(4 * hz)
  assert.equal(pending.resolve(serial, choice).accepted, true)
  run.advance(contactTick)
  assert(run.world.events.some((e) => e.kind === 'fail' && e.why === 'miss'))
  assert.deepEqual(run.world.state.items[0].location, { owner: b.id, hand: 'right' })
})

for (const reason of ['action', 'life'])
  test(`a stale ${reason} drops both speech and motion and releases depth`, () => {
    const { depth, run, a, packet, pending } = fixture()
    const serial = pending.begin(packet)
    run.advance(4 * hz)
    if (reason === 'action') run.world.cancel(a.id)
    else run.world.state.life++
    const reply = { ...choice, speech: { volume: 'normal' as const, text: 'Hello.' } }
    assert.deepEqual(pending.resolve(serial, reply), { accepted: false, stale: reason })
    assert(!run.channel(a.id).pending)
    assert.equal(depth.at(a.id, 1, [0.5, 0.5]), null)
    run.advance(2 * hz)
    assert(!run.world.events.some((e) => ['transfer', 'voice', 'start'].includes(e.kind)))
  })

test('a fresh continue leaves the same hand motion running, with no second start', () => {
  const { run, pending, a, packet } = fixture()
  pending.resolve(pending.begin(packet), choice)
  run.channel(a.id).inspect = true
  run.advance(10)
  const current = run.input(a.id)!
  const serial = pending.begin(current)
  const start = a.active!.start
  run.advance(20)
  assert.deepEqual(pending.resolve(serial, { ...choice, action: { action: 'continue' } }), {
    accepted: true,
    stale: null,
  })
  assert.equal(a.active!.start, start)
  run.advance(2 * hz)
  assert.equal(run.world.events.filter((e) => e.kind === 'start').length, 1)
  assert.equal(run.world.events.filter((e) => e.kind === 'transfer').length, 1)
})

test('replacing a temporary activity does not erase an earlier unfinished attempt', () => {
  const { run, pending, a, packet } = fixture()
  const { world } = run
  pending.resolve(pending.begin(packet), choice)
  run.advance(15)
  assert(world.interrupt(a.id, 'A sound.'))
  assert(world.enqueue(a.id, { action: 'bow', lowerEyes: true }))
  run.channel(a.id).inspect = true
  run.advance(5)
  const serial = pending.begin(run.input(a.id)!)
  run.advance(30)
  assert(pending.resolve(serial, { ...choice, action: { action: 'wait' } }).accepted)
  assert.equal(a.paused?.remaining[0].action, 'reach')
  run.advance(hz)
  assert(world.resume(a.id))
  run.advance(3 * hz)
  assert.equal(world.events.filter((e) => e.kind === 'transfer').length, 1)
  assert.deepEqual(world.state.items[0].location, { owner: a.id, hand: 'right' })
})

for (const item of [paper, stone])
  test('deliberate gaze and speech during a reach preserve one contact with ' + item.label, () => {
    const { run, depth, a, packet } = fixture(item)
    const slot = new Pending(run, depth, a.id, true)
    const send = (action, speech = null) =>
      slot.finish(slot.begin(run.input(a.id)), { action, speech })
    assert.equal(send(choice.action).motion, 'issued')
    assert.equal(a.fixation.target.x, 0)
    assert.equal(packet.tick, 0)
    run.channel(a.id).inspect = true
    run.advance(10)
    const active = a.active
    const heard = { text: 'Here.', volume: 'normal' }
    assert.equal(send({ action: 'look', yaw: 47, pitch: 4 }, heard).motion, 'issued')
    run.advance(40)
    assert.equal(a.active, active)
    assert.ok(Math.abs(a.gaze.yaw - (47 * Math.PI) / 180) < 1e-6)
    assert.equal(a.queue.length, 0)
    run.advance(140)
    const events = run.world.events
    assert.deepEqual(
      events.filter((e) => e.kind === 'transfer').map((e) => e.tick),
      [contactTick],
    )
    assert.deepEqual(
      events.filter((e) => e.kind === 'voice').map((e) => e.voice),
      [heard],
    )
    assert.equal(events.filter((e) => e.kind === 'cancel').length, 0)
    assert.deepEqual(run.world.state.items[0].location, { owner: a.id, hand: 'right' })
    assert.equal(a.fixation, undefined)
  })
test('invalid look leaves a prior hand target alone and the earlier serial policy still interrupts', () => {
  for (const coordinated of [true, false]) {
    const { run, depth, a, packet } = fixture()
    const slot = new Pending(run, depth, a.id, coordinated)
    slot.finish(slot.begin(packet), { action: choice.action, speech: null })
    run.channel(a.id).inspect = true
    run.advance(10)
    const before = structuredClone(a)
    const result = slot.finish(slot.begin(run.input(a.id)), {
      action: { action: 'look', frame: 909, uv: [0.4, 0.5] },
      speech: null,
    })
    assert.equal(result.motion, 'rejected')
    assert.deepEqual(a, before)
    const current = run.input(a.id)
    slot.finish(slot.begin(current), {
      action: { action: 'look', frame: current.targets.at(-1).frame, uv: [0.5, 0.5] },
      speech: null,
    })
    if (coordinated) assert.ok(Math.abs(a.fixation.target.x - 0.17) < 1e-6)
    run.advance(170)
    assert.equal(run.world.events.filter((e) => e.kind === 'transfer').length, Number(coordinated))
  }
})

test('the non-targeted point retains the archived command encoding', () => {
  const { pending, packet, a } = fixture()
  const serial = pending.begin(packet)
  pending.finish(serial, { action: { action: 'point', hand: 'right' }, speech: null })
  assert.equal(JSON.stringify(a.queue[0]), '{"action":"point","ticks":60,"hand":"right"}')
})

test('a face moves independently of an obsolete command but cannot cross lives', () => {
  const { pending, packet, run, a } = fixture()
  const world = run.world
  const face = { smile: 0.62, widen: 0, knit: 0, lift: 0.1, holdSeconds: 1 }
  const serial = pending.begin(packet)
  world.enqueue(a.id, { action: 'wait', ticks: 180 })
  const result = pending.finish(serial, { action: choice.action, speech: null, face })
  assert.equal(result.motion, 'obsolete')
  assert.equal(a.expression?.to.smile, 0.62)
  const second = pending.begin(packet)
  world.state.life++
  const late = pending.finish(second, { action: null, speech: null, face: { ...face, smile: 0 } })
  assert.equal(late.status, 'expired')
  assert.equal(a.expression?.to.smile, 0.62)
})
