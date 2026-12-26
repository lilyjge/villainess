import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PerspectiveCamera } from 'three'
import { Projections } from '../src/perception/projection.ts'

function fixture() {
  const camera = new PerspectiveCamera(57, 1.6, 0.036, 54)
  camera.updateMatrixWorld()
  const sessions = new Projections()
  sessions.enableTracking(['first', 'second'])
  function render(tick: number, detail = 1, side = 'first', visible = true) {
    const w = 448 * detail,
      h = 280 * detail
    const color = new Uint8Array(w * h * 4),
      depth = new Uint8Array(w * h * 4)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = 4 * (x + w * y)
        const selected =
          visible && Math.abs(x - w / 2) < 10 * detail && Math.abs(y - h / 2) < 10 * detail
        color[i + 1] = selected ? 248 : 150
        depth[i] = selected ? 253 : 255
      }
    sessions.record(side, tick / 10 + 1, tick, camera, w, h, depth)
    sessions.colors(side, tick / 10 + 1, color)
    // Simulate the renderer reusing its pixel buffer.
    color.fill(0)
  }
  return { sessions, render }
}

test('a watched patch survives a detailed exposure without sharing eligibility', () => {
  const { sessions, render } = fixture()
  render(0)
  render(0, 1, 'second', false)
  const release = sessions.retain('first', [1])
  render(10, 2)
  render(20)
  const first = sessions.tracker('first')!
  const second = sessions.tracker('second')!
  assert.equal(second.follow(1, [0.5, 0.5], 0), undefined)
  assert.equal(first.follow(1, [0.5, NaN], 20), undefined)
  assert.equal(first.follow(1, [0.5, 1.5], 20), undefined)
  assert.equal(first.follow(11, [0.5, 0.5], 20), undefined)
  assert.equal(first.follow(1, [0.5, 0.5], 27)?.ticks, 3)
  release()
  render(30)
  assert.ok(first.advance())
  render(40, 1, 'first', false)
  assert.equal(first.advance(), undefined)
  assert.equal(first.status, 'lost')
  render(50)
  assert.equal(first.advance(), undefined)
  assert.equal(first.status, 'lost')
  assert.equal(first.follow(1, [0.5, 0.5], 50), undefined)
  assert.ok(first.follow(6, [0.5, 0.5], 50))
  sessions.clear()
  assert.equal(sessions.tracker('first'), undefined)
})

test('missing or too old visual evidence cannot reconnect an earlier patch', () => {
  const { sessions, render } = fixture()
  render(0)
  const release = sessions.retain('first', [1])
  render(20)
  const first = sessions.tracker('first')!
  assert.equal(first.follow(1, [0.5, 0.5], 20), undefined)
  for (let t = 30; t <= 390; t += 10) render(t)
  // The depth lease lasts through the decision. The motion trace is bounded.
  assert.ok(sessions.at('first', 1, [0.5, 0.5]))
  assert.equal(first.follow(3, [0.5, 0.5], 390), undefined)
  release()
  assert.equal(sessions.at('first', 1, [0.5, 0.5]), null)
})
