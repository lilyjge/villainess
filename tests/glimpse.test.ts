import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { readTape } from '../src/day/tape.ts'
import { recordRoutines } from '../src/day/capture.ts'
import { Glimpses } from '../src/perception/glimpse.ts'
import { Scheduler } from '../src/agent/scheduler.ts'
import { desktop, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { begin } from '../src/review.ts'
import type { Sight } from '../src/perception/evidence.ts'

const width = 160,
  height = 112
function stream(edges = false) {
  const camera = new PerspectiveCamera(60, width / height, 0.036, 54)
  const depth = new Projections()
  const buffer = depth.glimpses('one', false, edges)
  function observe(
    tick: number,
    peak = false,
    patch: Partial<Sight> = {},
    near = false,
    busy = false,
  ) {
    const frame = tick / 10 + 1
    const view = picture(peak)
    const data = new Uint8Array(width * height * 4)
    for (let i = 0; i < data.length; i += 4) data[i] = near ? 225 : 252
    depth.record('one', frame, tick, camera, width, height, data)
    buffer.observe({ ...view, sense: 'sight', tick, frame, moving: false, ...patch }, busy)
  }
  return { buffer, camera, observe, depth }
}
function picture(peak = false) {
  // A small patch crosses a cell boundary and disappears.
  const luma = Array((width * height) / 64).fill(110)
  if (peak) for (const i of [105, 106, 125, 126, 146]) luma[i] = 30
  return { width, height, png: 'data:image/png;base64,AA==', luma }
}

test('a returning patch competes for one place with no new depth lease', () => {
  const { observe, buffer, depth } = stream()
  observe(0)
  observe(10, true)
  observe(20)
  observe(220)
  assert.equal(depth.at('one', 2, [0.5, 0.5]), null)
  assert.deepEqual(buffer.take(220), { width, height, png: picture().png, frame: 2, tick: 10 })
  assert.equal(buffer.take(220), undefined)
})
test('self movement, competing work, far dates and illuminance changes do not leave a picture', () => {
  for (const which of [
    'moving',
    'near',
    'motion',
    'busy',
    'empty',
    'steady',
    'stale',
    'light',
    'missing',
  ]) {
    const { observe, buffer, camera, depth } = stream()
    observe(0)
    if (which === 'motion') camera.matrixWorld.makeTranslation(0.3, 0, 0)
    const patch: Partial<Sight> = { moving: which === 'moving' }
    if (which === 'light') patch.luma = picture().luma.fill(30)
    observe(10, which !== 'empty', patch, which === 'near', which === 'busy')
    camera.matrixWorld.identity()
    if (which === 'missing') depth.clear()
    observe(20, which === 'steady')
    assert.equal(buffer.take(which === 'stale' ? 380 : 20), undefined, which)
  }
})
test('three high-contrast samples need nearby returning edges of both polarities', () => {
  for (const mode of ['old', 'compact', 'uniform', 'few', 'scattered', 'near', 'away']) {
    const { observe, buffer } = stream(mode !== 'old')
    const initial = picture().luma
    const luma = initial.slice()
    for (const i of [105, 125]) luma[i] -= 34
    luma[126] += mode === 'uniform' ? -33 : 33
    luma[106] += 17
    if (mode !== 'few') luma[mode === 'scattered' ? 188 : 145] -= 19
    observe(0)
    observe(10, false, { luma }, mode === 'near')
    if (mode === 'away') initial[106] += 9
    observe(20, false, { luma: initial })
    assert.equal(buffer.take(20)?.tick, mode === 'compact' ? 10 : undefined, mode)
  }
})

test('a brief change adds no wakeup and preserves the current picture at the image limit', () => {
  for (const budget of [2, 3]) {
    const camera = new PerspectiveCamera(60, width / height, 0.036, 54)
    const depth = new Projections()
    const run = begin(
      { title: 'A brief movement', setup: desktop(stone) },
      (s, p, n) => {
        const data = new Uint8Array(width * height * 4)
        data.fill(252)
        depth.record(p.id, n, s.tick, camera, width, height, data)
        return picture(s.tick === 30)
      },
      () => {},
    )
    const actor = run.world.state.people[0].id
    const scheduler = new Scheduler(run, depth, actor, {
      policy: 'deliberate',
      images: budget,
      glimpses: true,
    })
    const { serial } = scheduler.request(run.input(actor)!)
    scheduler.finish(serial, { action: null, speech: null, reconsiderAfterSeconds: 3 })
    for (let i = 0; i < 180; i++) {
      assert(!scheduler.ready)
      scheduler.beforeStep()
      run.step()
      scheduler.afterStep(0)
    }
    assert.ok(scheduler.ready)
    const { packet } = scheduler.request()
    assert.deepEqual(
      packet.images.map((i) => i.tick),
      budget === 2 ? [180] : [30, 180],
    )
    assert.deepEqual(
      packet.targets.map((t) => t.frame),
      [19],
    )
    assert.equal(scheduler.remaining, 0)
    assert.equal(scheduler.counts.requests, 2)
    scheduler.abort()
  }
})

test('motion can retain one actual image, expires and is reported once', () => {
  for (const mode of ['ordinary', 'busy', 'late', 'moving']) {
    const movement = {
      start: 0,
      peak: 10,
      tick: 30,
      pattern: 'down and back',
      where: 'ahead',
    } as const
    const buffer = new Glimpses(
      () => undefined,
      (view) => (view.tick === 30 ? movement : undefined),
    )
    for (let tick = 0; tick <= 30; tick += 10)
      buffer.observe(
        { ...picture(), tick, frame: tick + 1, sense: 'sight', moving: mode === 'moving' },
        mode === 'busy',
      )
    const tick = mode === 'late' ? 400 : 90
    assert.equal(buffer.take(tick)?.tick, mode === 'ordinary' ? 10 : undefined)
    assert.equal(buffer.takeMotion(tick), mode === 'ordinary' ? movement : undefined)
    assert.equal(buffer.takeMotion(tick), undefined)
  }
})
test('a recorded glimpse must predate the decision and use a recognized direction', () => {
  const fixture = recordRoutines(2)
  const check = (patch: object) => {
    const briefMotion = {
      start: 5,
      peak: 25,
      tick: 45,
      pattern: 'down and back' as const,
      where: 'ahead' as const,
      ...patch,
    }
    const turn = {
      tick: 100,
      opened: 60,
      seat: 0,
      briefMotion,
      result: { status: 'finished' as const },
    }
    readTape({ ...fixture, turns: [turn] })
  }
  check({})
  for (const patch of [
    { tick: 61 },
    { start: -2 },
    { peak: 0 },
    { peak: 45 },
    { where: 'behind' },
    { pattern: 'agreement' },
  ])
    assert.throws(() => check(patch), /Invalid turn/)
})
