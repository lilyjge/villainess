import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PerspectiveCamera } from 'three'
import { Scheduler } from '../src/agent/scheduler.ts'
import { desktop, stone } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import { begin } from '../src/review.ts'
import type { Sight } from '../src/perception/evidence.ts'

const width = 160,
  height = 112
function stream() {
  const camera = new PerspectiveCamera(60, width / height, 0.036, 54)
  const depth = new Projections()
  const buffer = depth.glimpses('one')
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
