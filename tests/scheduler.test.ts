import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { Scheduler, type Response, type Schedule } from '../src/agent/scheduler.ts'
import { desktop, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { begin } from '../src/review.ts'
import { hz } from '../src/world/types.ts'

function simulation(schedule: Partial<Schedule> = {}) {
  const depth = new Projections()
  const camera = new PerspectiveCamera()
  camera.projectionMatrixInverse.identity()
  const run = begin(
    { title: 'A noisy desk', setup: desktop(stone) },
    (s, p, n) => {
      camera.matrixWorld.makeTranslation(0, 1.06 + stone.height, 0)
      depth.record(p.id, n, s.tick, camera, 1, 1, new Uint8Array([128, 0, 0, 0]))
      return { width: 1, height: 1, luma: [10], png: 'data:image/png;base64,AA==' }
    },
    () => {},
  )
  const { world } = run
  const [a, b] = world.state.people
  const scheduler = new Scheduler(run, depth, a.id, { policy: 'local', images: 10, ...schedule })
  const open = scheduler.request(run.input(a.id)!)
  function advance(ticks: number) {
    for (let i = 0; i < ticks; i++) {
      const cursor = run.signals.length
      scheduler.beforeStep()
      run.step()
      scheduler.afterStep(cursor)
    }
  }
  return { scheduler, open, run, world, a, b, advance, depth }
}

const keep: Response = {
  observation: 'Looking.',
  intention: 'Stay here.',
  evidence: ['self'],
  indication: 'none',
  speech: null,
  action: { action: 'continue' },
  focus: 'ordinary',
  reconsider: 8,
}
const reach: Response = {
  ...keep,
  action: { action: 'reach', frame: 1, hand: 'right', uv: [0.5, 0.5] },
}

test('a quiet periodic observation need not cause a call; the actor chooses when to reconsider', () => {
  const { scheduler, open, advance } = simulation({ images: 2 })
  scheduler.resolve(open.serial, keep)
  advance(4 * hz)
  assert(!scheduler.ready)
  assert.equal(scheduler.watch.counts.periodic, 2)
  assert.equal(scheduler.counts.requests, 1)
  advance(4 * hz)
  assert(scheduler.ready)
  const next = scheduler.request()
  assert.deepEqual(next.packet.triggers, ['periodic'])
  assert.equal(scheduler.remaining, 0)
  scheduler.resolve(next.serial, keep)
  advance(9 * hz)
  assert(!scheduler.ready)
  assert.throws(() => scheduler.request(), /due/)
})

test('speech, a transient view and touch survive a long wait, without reusing their targets', () => {
  const { scheduler, open, run, world, advance, a, b, depth } = simulation()
  depth.change = (_, __, s) => ({
    raw: 0,
    aligned: 0,
    foreground: 0,
    revealed: 0,
    edge: 0,
    cluster: s.tick === 40 ? 0.05 : 0,
  })
  advance(10)
  world.say(b.id, { text: 'Wait here.', volume: 'normal' })
  advance(40)
  world.stimulate(a.id, { site: 'left cuff', direction: 'outward', strength: 0.8 })
  world.say(b.id, { text: 'Come back.', volume: 'normal' })
  advance(5 * hz)
  assert(!scheduler.ready)
  assert.throws(() => scheduler.request(), /pending/)
  scheduler.resolve(open.serial, keep)
  advance(10)
  const next = scheduler.request()
  assert.deepEqual(
    next.packet.images.map((i) => i.tick),
    [40, 360],
  )
  assert.deepEqual(
    next.packet.targets.map((t) => t.frame),
    [37],
  )
  assert.deepEqual(
    next.packet.sensations.filter((c) => c.sense === 'hearing').map((c) => c.words),
    ['Wait here.', 'Come back.'],
  )
  assert(next.packet.sensations.some((c) => c.sense === 'touch' && c.tick === 50))
  assert.equal(scheduler.counts.delayedWords, 2)
  assert.equal(scheduler.watch.counts.pendingViews, 35)
  assert.equal(run.world.state.tick, 360)
  assert.deepEqual(
    scheduler.resolve(next.serial, {
      ...reach,
      action: { action: 'reach', hand: 'right', frame: 5, uv: [0.5, 0.5] },
    }),
    { accepted: false, stale: null },
  )
  assert(!a.queue.length)
})

test('a second obligation during reasoning interrupts a reach before or after contact', () => {
  for (const when of [40, 90]) {
    const { scheduler, open, world, advance, a, b } = simulation({ watchStart: true })
    scheduler.resolve(open.serial, reach)
    advance(10)
    const follow = scheduler.request()
    assert.equal(follow.packet.self.activity, 'reach')
    advance(when - 10)
    world.say(b.id, { text: 'Excuse me.', volume: 'normal' })
    advance(4 * hz)
    const stale = scheduler.resolve(follow.serial, {
      ...keep,
      focus: 'busy',
      speech: { text: 'Too late.', volume: 'normal' },
      action: { action: 'resume' },
    })
    assert.equal(stale.stale, 'action')
    assert.equal(scheduler.counts.pauses, 1)
    advance(10)
    const next = scheduler.request()
    const p = next.packet
    assert.equal(p.self.paused?.unfinished, when === 40 ? 'reach' : 'idle')
    assert.equal(p.self.hands.right, when === 40 ? 'empty' : 'light load')
    assert.equal(
      p.sensations.filter((c) => c.sense === 'hearing' && c.words === 'Excuse me.').length,
      1,
    )
    assert.equal(scheduler.counts.delayedWords, 1)
    scheduler.resolve(next.serial, { ...keep, action: { action: 'resume' } })
    advance(3 * hz)
    assert.deepEqual(world.state.items[0].location, { owner: a.id, hand: 'right' })
    assert.equal(world.events.filter((e) => e.kind === 'transfer').length, 1)
    assert.equal(world.events.filter((e) => e.kind === 'voice').length, 1)
  }
})

test('finishing one step invalidates the old choice, keeps sensory evidence and cannot cross lives', () => {
  const { scheduler, open, world, advance, a, b } = simulation()
  world.say(b.id, { text: 'Morning.', volume: 'call' })
  advance(10)
  scheduler.resolve(open.serial, { ...keep, action: { action: 'wait' } })
  advance(10)
  const second = scheduler.request()
  assert.equal(second.packet.self.activity, 'wait')
  advance(80)
  assert.equal(scheduler.resolve(second.serial, keep).stale, 'action')
  advance(10)
  const third = scheduler.request()
  assert(third.packet.sensations.some((s) => s.sense === 'hearing' && s.words === 'Morning.'))
  world.state.life++
  assert.equal(scheduler.resolve(third.serial, reach).stale, 'life')
  advance(500)
  assert(!scheduler.ready && !a.active)
})

test('focus changes sensitivity, and a new reveal can follow the start of motion', () => {
  for (const focus of ['busy', 'ordinary', 'watching'] as const) {
    const { scheduler, open, advance, depth } = simulation()
    depth.change = (_, __, s) => ({
      raw: 0.1,
      aligned: 0.02,
      foreground: 0.01,
      revealed: s.tick === 20 ? 0.03 : 0,
      edge: 0,
      cluster: 0.004,
    })
    scheduler.resolve(open.serial, { ...keep, focus })
    advance(10)
    assert.equal(scheduler.ready, focus === 'watching')
    advance(10)
    assert(scheduler.ready)
    const next = scheduler.request()
    assert.deepEqual(next.packet.triggers, focus === 'watching' ? ['change', 'reveal'] : ['reveal'])
    scheduler.abort()
    assert(!scheduler.busy)
    assert.throws(() => scheduler.resolve(next.serial, keep), /matching/)
  }
})

test('periodic dispatch waits despite a local event, retaining the testimony', () => {
  const { scheduler, open, advance, world, b } = simulation({ policy: 'periodic' })
  scheduler.resolve(open.serial, { ...keep, reconsider: 2 })
  world.say(b.id, { text: 'Over here.', volume: 'normal' })
  advance(3 * hz)
  assert(!scheduler.ready)
  advance(hz)
  const next = scheduler.request()
  assert(next.packet.sensations.some((s) => s.sense === 'hearing' && s.words === 'Over here.'))
  assert.equal(next.packet.tick, 4 * hz)
})

const deliberate = { policy: 'deliberate' as const, images: 30 }
const silent = { speech: null, action: null, reconsiderAfterSeconds: null }

test('one final stop across contact, no automatic speech reflex or draft effects', () => {
  for (const age of [72, 73, 160]) {
    for (const timeout of [false, true]) {
      const { scheduler, open, world, advance, a, b } = simulation({
        ...deliberate,
        watchStart: true,
      })
      scheduler.finish(open.serial, { ...silent, action: reach.action })
      advance(10)
      const next = scheduler.request()
      advance(15)
      world.say(b.id, { text: 'Wait.', volume: 'normal' })
      advance(age - 25)
      assert.equal(scheduler.counts.pauses, 0)
      const reply = {
        ...silent,
        action: { action: 'stop' as const, activity: 'activity:0' },
        speech: { text: 'Yes.', volume: 'normal' as const },
      }
      const result = scheduler.finish(next.serial, timeout ? null : reply)
      assert.throws(() => scheduler.finish(next.serial, reply), /matching/)
      assert.equal(result.status, timeout ? 'timeout' : 'finished')
      if (result.status === 'finished')
        assert.equal(result.motion, age < 135 ? 'issued' : 'obsolete')
      advance(10 - (age % 10))
      const after = scheduler.request()
      assert.equal(
        after.packet.sensations.filter((c) => c.sense === 'hearing' && c.words === 'Wait.').length,
        1,
      )
      scheduler.finish(after.serial, silent)
      advance(150)
      assert.equal(
        world.events.filter((e) => e.kind === 'transfer').length,
        timeout || age >= 73 ? 1 : 0,
      )
      assert.equal(
        world.events.filter((e) => e.actor === a.id && e.kind === 'voice').length,
        timeout ? 0 : 1,
      )
    }
  }
})

test('a refreshed view replaces the original lease but preserves pending words and life', () => {
  const { scheduler, open, world, advance, a, b, depth, run } = simulation(deliberate)
  world.say(b.id, { text: 'Hello.', volume: 'normal' })
  advance(209)
  run.channel(a.id).inspect = true
  advance(1)
  const now = scheduler.refresh(open.serial)
  assert.equal(now.tick, 210)
  assert.equal(now.targets[0].frame, 22)
  assert.equal(depth.at(a.id, 1, [0.5, 0.5]), null)
  advance(240)
  assert(depth.at(a.id, 22, [0.5, 0.5]))
  world.state.life++
  assert.throws(() => scheduler.refresh(open.serial))
  assert.deepEqual(
    scheduler.finish(open.serial, { ...silent, speech: { text: 'No.', volume: 'call' } }),
    { status: 'expired' },
  )
  assert.equal(depth.at(a.id, 22, [0.5, 0.5]), null)
  assert(!world.events.some((e) => e.actor === a.id && e.kind === 'voice'))
})

test('a late stop cannot affect the next movement, even another of the same kind', () => {
  const { scheduler, open, world, advance, a, b } = simulation(deliberate)
  scheduler.finish(open.serial, {
    ...silent,
    action: { action: 'wait' },
    reconsiderAfterSeconds: 0.25,
  })
  advance(20)
  const { serial } = scheduler.request()
  advance(42)
  world.enqueue(a.id, { action: 'wait', ticks: 100 })
  advance(10)
  const result = scheduler.finish(serial, {
    ...silent,
    action: { action: 'stop', activity: 'activity:0' },
    speech: { text: 'Here.', volume: 'normal' },
  })
  assert.deepEqual(result, { status: 'finished', spoken: true, motion: 'obsolete' })
  assert.equal(a.active?.start, 62)
  assert(!b.active)
})

test('only legacy recordings defer an explicit reminder near movement completion', () => {
  for (const [legacyCourt, words] of [[true, true], [true, false], [false, false]]) {
    const { scheduler, open, world, advance, b } = simulation({ ...deliberate, legacyCourt })
    scheduler.finish(open.serial, {
      ...silent,
      action: { action: 'wait' },
      reconsiderAfterSeconds: 0.8,
    })
    advance(42)
    if (words) world.say(b.id, { text: 'Oh!', volume: 'normal' })
    advance(8)
    assert.equal(scheduler.ready, words || !legacyCourt)
    if (!words && legacyCourt) {
      advance(10)
      assert(scheduler.ready)
    }
  }
})

test('a long reminder survives a voice, a second reminder and ordinary quiet checks', () => {
  const { scheduler, open, advance, world, b } = simulation(deliberate)
  scheduler.finish(open.serial, { ...silent, reconsiderAfterSeconds: 90 })
  advance(10 * hz)
  assert(!scheduler.ready)
  world.say(b.id, { text: 'Hello.', volume: 'normal' })
  advance(10)
  const heard = scheduler.request()
  assert(heard.packet.triggers.includes('voice'))
  scheduler.finish(heard.serial, { ...silent, reconsiderAfterSeconds: 2 })
  advance(2 * hz)
  const early = scheduler.request()
  assert(early.packet.triggers.includes('reminder'))
  scheduler.finish(early.serial, silent)
  advance(60 * hz - 10)
  assert(!scheduler.ready)
  advance(10)
  const quiet = scheduler.request()
  assert.deepEqual(quiet.packet.triggers, ['periodic'])
  scheduler.finish(quiet.serial, silent)
  advance(90 * hz - world.state.tick)
  assert.deepEqual(scheduler.request().packet.triggers, ['reminder'])
})
