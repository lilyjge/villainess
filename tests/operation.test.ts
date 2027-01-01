import { test } from 'node:test'
import assert from 'node:assert/strict'
import { build } from 'vite'
import { detour } from '../src/operation/around.ts'
import { findPatch, sight, type Patch } from '../src/operation/vision.ts'
import { take, put, changed, levels } from '../src/operation/reach.ts'
import { Playback, open } from '../src/lab/playback.ts'
import { roomStudies, targetTrial } from '../src/content/operation.ts'
import type { Personal } from '../src/physical/senses.ts'

function sample(): Personal {
  const run = new Playback(targetTrial(0))
  try {
    run.advance(12)
    const p = run.senses.read(0)
    p.image = { png: '', width: 48, height: 30, frame: 10, tick: 10 }
    return p
  } finally {
    run.free()
  }
}
const mark: Patch = {
  frame: 10,
  box: [34, 17, 41, 24],
  pixels: 64,
  uv: [0.79, 0.67],
  bearing: -0.33,
  estimate: [-0.17, 1.09, 0.39],
}

test('the compiled operator only includes personal vision and kinematics', async () => {
  const bundle = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: 'src/operation/driver.ts', name: 'Control', formats: ['iife'] },
    },
  })
  const content = (Array.isArray(bundle) ? bundle[0] : bundle).output[0]
  assert.equal(content.type, 'chunk')
  for (const path of content.moduleIds) {
    assert.match(
      path.replaceAll('\\', '/'),
      /\/src\/(operation\/[a-z]+|physical\/(skills|schema|hand)|core\/plan)\.ts$/,
    )
  }
  assert.deepEqual(content.imports, [])
})

test('sight picks a single contiguous colour, rejects small flecks and handles either side', () => {
  const p = sample(),
    { width, height } = p.image!
  const rgba = new Uint8ClampedArray(4 * width * height)
  const block = (x: number, y: number, size: number, rgb = [232, 20, 41]) => {
    for (let i = 0; i < size; i++)
      for (let j = 0; j < size; j++) rgba.set([...rgb, 255], 4 * ((y + i) * width + x + j))
  }
  block(1, 3, 3)
  block(32, 1, 6, [84, 82, 80])
  block(5, 21, 6, [20, 220, 20])
  assert.equal(sight(p, rgba), null)
  assert(sight(p, rgba, 120)!.estimate[0] > 0)
  block(34, 17, 8)
  const hit = sight(p, rgba)!
  assert.deepEqual(hit.box, mark.box)
  assert.equal(hit.pixels, 64)
  assert(hit.estimate[0] < 0 && hit.bearing < 0 && hit.estimate[2] > 0)
  assert.equal(sight({ ...p, body: undefined }, rgba), null)
  assert.throws(() => findPatch(rgba, 47, height))
  const seam = new Uint8ClampedArray(4 * 10 * 6)
  for (let i = 0; i < 6; i++) for (const x of [0, 9]) seam.set([232, 20, 41, 255], 4 * (i * 10 + x))
  assert.equal(findPatch(seam, 10, 6), null, 'rows cannot wrap at the image edge')
})

test('a visual correction needs a newer, visible, sufficiently displaced patch', () => {
  const moved: Patch = { ...mark, uv: [0.71, 0.68] }
  assert(!changed(mark, null))
  assert(!changed(mark, moved))
  assert(!changed(mark, { ...mark, frame: 20, uv: [0.792, 0.67] }))
  assert(changed(mark, { ...moved, frame: 20 }))
})

test('joint, wrist and pixel use the same times, independent arm and hand controls and old exposure', () => {
  const p = sample()
  for (const mode of levels) {
    const orders = take(mode, mark)
    assert.deepEqual([...new Set(orders.map((o) => o.after))], [0, 65, 119, 162])
    const place = put(mode, p, 'R')
    assert.deepEqual([...new Set(place.map((o) => o.after))], [0, 64, 116, 154])
    for (const { after, input } of [...orders, ...place]) {
      assert.equal(after + input.duration, 375)
      if (mode === 'joint') {
        assert(input.kind === 'joint' && input.joint.endsWith('_R') && input.mode === 'position')
      } else {
        assert(input.kind === 'grip' || input.kind === (mode === 'wrist' ? 'reach' : 'pixel'))
        assert.equal(input.side, 'R')
        if (input.kind === 'pixel') assert.equal(input.frame, 10)
      }
    }
  }
  assert(
    take('joint', { ...mark, uv: [0.22, 0.68] }).every(
      ({ input }) => input.kind === 'joint' && input.joint.endsWith('_L'),
    ),
  )
})

test('a detour needs a visible mark and placement needs opposed touch on the chosen hand', () => {
  const p = sample()
  const fresh = detour('wrist', true)
  assert.equal(fresh(p, null).action, 'lost')
  const fixed = detour('joint', false),
    variable = detour('joint', true)
  for (const next of [fixed, variable]) {
    assert.equal(next(p, { ...mark, estimate: [-0.15, 1.09, 3] }).action, 'around')
    assert.equal(next(p, { ...mark, estimate: [0.5, 1.09, 1.2] }).action, 'approach')
  }
  const far: Patch = { ...mark, estimate: [-0.2, 1.09, 0.58] }
  assert.equal(fixed(p, far).action, 'grasp')
  assert.equal(variable(p, far).action, 'closer')
  assert.equal(variable(p, mark).action, 'grasp')
  const touch = (segment: string) => ({
    segment,
    newtons: 0.4,
    at: [0, 0, 0] as [number, number, number],
    kPa: 4,
  })
  p.body!.touch = [touch('ThumbTip_R'), touch('Middle_L')]
  assert.equal(fixed(p, null).action, 'miss')
  p.body!.touch.push(touch('Middle_R'))
  assert.equal(variable(p, null).action, 'place')
  assert.equal(new Set(roomStudies.map((s) => s.fixture.name)).size, 6)
})

test('a shorter approach can release a missed grip, re-expose, and attempt once more', () => {
  const p = sample()
  const next = detour('joint', true, true)
  const first = next(p, { ...mark, estimate: [-0.15, 1.09, 3] })
  assert.equal(
    first.plan.filter(({ input }) => input.kind === 'step' && input.forward > 0).length,
    4,
  )
  assert.equal(next(p, { ...mark, estimate: [0.5, 1.09, 1.2] }).action, 'approach')
  assert.equal(next(p, mark).action, 'grasp')
  const withdraw = next(p, null)
  assert.equal(withdraw.action, 'withdraw')
  assert(withdraw.plan.every((o) => o.input.kind === 'joint'))
  assert.equal(next(p, { ...mark, frame: 210, uv: [0.67, 0.63] }).action, 'grasp')
  assert.equal(next(p, null).action, 'miss')
  assert.throws(() => take('wrist', { uv: mark.uv, frame: 10 }), /estimate/)
  assert.equal(take('pixel', { uv: mark.uv, frame: 10 }).length, 4)
})

test('cancel a queued grasp before contact, switch aim and replay the exact motor results', () => {
  const run = new Playback(targetTrial(3))
  try {
    run.advance(20)
    const start = run.w.commands.length
    const schedule = (hit: Patch) => {
      for (const { after, input } of take('wrist', hit))
        assert(run.send(0, input, 96 + after - run.w.tick))
    }
    schedule(mark)
    run.advance(60)
    const end = run.w.commands.length
    for (let j = start; j < end; j++) assert(run.cancel(j))
    schedule({ ...mark, estimate: [-0.14, 1.09, 0.39], frame: 70 })
    run.advance(272)
    assert(run.w.at('loose0')[1] > 1.17)
    const archive = run.archive()
    const replay = open(archive)
    try {
      assert.deepEqual(replay.w.save(), archive.current)
      replay.seek(79)
      assert.equal(replay.w.commands.length, end)
      assert(replay.w.commands.slice(start).every((c) => c.cancelled === undefined))
      replay.advance(1)
      assert(replay.w.commands.slice(start, end).every((c) => c.cancelled === 80))
    } finally {
      replay.free()
    }
  } finally {
    run.free()
  }
})
