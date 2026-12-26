import assert from 'node:assert/strict'
import { test } from 'node:test'
import { PathMemory } from '../src/perception/path-memory.ts'
import { distance } from '../src/core/plan.ts'
import { World } from '../src/world/world.ts'
import { hz, type Setup } from '../src/world/types.ts'
import { desktop } from '../src/content/reach.ts'
import { begin } from '../src/review.ts'
import { issue } from '../src/agent/controller.ts'
import { Projections } from '../src/perception/projection.ts'

const origin = { x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 0.24 } }
const floor = { left: -8, right: 8, near: 8, far: -8 }
const room = (): Setup => ({
  people: [{ id: 'a', ...origin }],
  tables: [],
  panels: [],
  cases: [],
  items: [],
  floor,
})
const back = (w: World, mem: PathMemory, frame = 1) => {
  const c = mem.retrace(frame, w.state.tick, w.body('a'))
  assert(c && c.action === 'walk' && c.trail)
  return c
}
function practice(w: World) {
  const mem = new PathMemory(),
    p = w.body('a')
  mem.record(1, 0, p)
  assert(
    w.enqueue('a', { action: 'walk', to: { x: 0, z: 2 } }, { action: 'walk', to: { x: 2, z: 2 } }),
  )
  for (let i = 1; i <= 48; i++) {
    w.advance(10)
    mem.record(i + 1, w.state.tick, p)
  }
  assert.deepEqual([p.x, p.z], [2, 2])
  return mem
}
test("a nameless corner can be retraced using one's own motion between private exposures", () => {
  const w = new World(room())
  const mem = practice(w)
  const c = back(w, mem)
  assert(c.trail!.some((p) => distance(p, { x: 0, z: 2 }) < 0.15))
  assert(distance(c.to, origin) < 0.12)
  assert(w.enqueue('a', c))
  const p = w.body('a')
  for (let i = 0; i < 8 * hz; i++) {
    w.step()
    assert(p.x < 0.15 || p.z > 1.86)
  }
  assert(distance(p, origin) < 0.12)
  assert.equal(p.last, 'arrive')
  assert(!p.active)
  assert(Math.abs(p.gaze.pitch - 0.24) < 0.035)
})
test('after a bend, a pause and a saved reload resume only the remaining trail', () => {
  const w = new World(room())
  const mem = practice(w)
  w.enqueue('a', back(w, mem))
  for (let i = 0; i < 5 * hz && w.body('a').z > 1.55; i++) w.step()
  assert(w.interrupt('a', 'A sound'))
  const copy = new World(w.save())
  for (const scene of [w, copy]) {
    scene.advance(60)
    assert(scene.resume('a'))
    for (let i = 0; i < 4 * hz; i++) {
      scene.step()
      assert(scene.body('a').z < 1.6)
    }
    assert(distance(scene.body('a'), origin) < 0.12)
  }
  assert.deepEqual(w.save(), copy.save())
})
test('a closing screen is encountered on return without a remote warning or a hidden shortcut', () => {
  const layout = room()
  layout.panels = [{ x: 1, y: 0, z: 2, height: 2, width: 0.08, depth: 1.45, open: true, loss: 18 }]
  const w = new World(layout)
  const mem = practice(w)
  const c = back(w, mem)
  w.state.panels[0].open = false
  assert.deepEqual(back(w, mem), c)
  w.enqueue('a', c)
  w.advance(10 * hz)
  assert(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
  assert(w.body('a').x > 1.35 && w.body('a').x < 1.8)
})
test('an imprecise route cannot cross static geometry or the floor edge', () => {
  for (const to of [
    { x: 0, z: 5 },
    { x: 9, z: 0 },
  ]) {
    const layout = room()
    layout.tables.push({ x: 0, y: 0, z: 2, width: 1.4, depth: 0.52, height: 1 })
    const w = new World(layout)
    assert(w.enqueue('a', { action: 'walk', to, trail: [] }))
    w.advance(13 * hz)
    assert(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
    assert(w.body('a').z < 1.5 && w.body('a').x < 8)
  }
})
test('estimates are observer relative and include the last few steps taken while waiting', () => {
  const a = new PathMemory(),
    b = new PathMemory()
  const one = { ...origin, x: 3, z: -1 }
  const two = { ...origin, x: -1, z: 3, yaw: Math.PI / 2 }
  a.record(1, 0, one)
  b.record(1, 0, two)
  a.record(2, 10, { ...one, z: -0.844 })
  b.record(2, 10, { ...two, x: -0.844 })
  const first = a.retrace(1, 17, { ...one, z: -0.73 })
  const second = b.retrace(1, 17, { ...two, x: -0.73 })
  assert(first?.action === 'walk' && second?.action === 'walk')
  assert(distance(first.to, one) < 0.01 && distance(second.to, two) < 0.01)
  assert.throws(() => a.record(1, 20, origin))
  assert.equal(a.retrace(9, 17, one), null)
  assert.equal(a.retrace(1, 9, one), null)
  assert.equal(a.retrace(1, 17, { ...one, x: -22 }), null)
  a.record(3, 181 * hz, one)
  assert.equal(a.retrace(1, 181 * hz, one), null)
})
test('returning needs the private host attachment and the right capability, never an arbitrary frame', () => {
  const run = begin(
    { title: 'desk', setup: desktop() },
    () => ({ width: 1, height: 1, luma: [0], png: 'data:image/png;base64,AA==' }),
    () => {},
  )
  const id = 'reader'
  const trace = new PathMemory()
  trace.record(1, 0, run.world.body(id))
  run.channel(id).path = trace
  const packet = run.input(id)!
  const attempt = (proof?: number) =>
    issue(
      run,
      new Projections(),
      id,
      packet,
      { action: { action: 'walk', retrace: 1 }, speech: null },
      true,
      proof,
    )
  assert(!attempt(1))
  packet.actions = [...packet.actions, 'retrace']
  assert(!attempt() && !attempt(2))
  assert.equal(run.world.body(id).queue.length, 0)
  assert(attempt(1))
})
