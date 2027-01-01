import { test } from 'node:test'
import assert from 'node:assert/strict'
import { slipping } from '../src/content/manipulation.ts'
import { start } from '../src/content/physical.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { Senses } from '../src/physical/senses.ts'
import { pointVelocity, skin, slipping as detect } from '../src/physical/touch.ts'
import { mj } from '../src/physical/mj.ts'
import { xyz, sub } from '../src/physical/schema.ts'

test('contact speed includes rotation of the load and the moving hand at the contact point', () => {
  const w = start(slipping())
  const buffer = new mj.DoubleBuffer(6)
  try {
    w.advance(246)
    const { model: m, data: d } = w
    let moving = 0
    for (const c of w.contacts)
      for (const g of [c.a, c.b]) {
        mj.mj_objectVelocity(m, d, mj.mjtObj.mjOBJ_GEOM.value, g, buffer, 0)
        const [a, b, l, x, y, z] = buffer.GetView()
        const [u, v, r] = sub(c.point, xyz(d.geom_xpos, g))
        const p = pointVelocity(w, m.geom_bodyid[g], c.point)
        assert(
          Math.hypot(p[0] - x - b * r + l * v, p[1] - y - l * u + a * r, p[2] - z - a * v + b * u) <
            1e-8,
        )
        if (Math.hypot(...p) > 0.01) moving++
      }
    assert(moving > 1)
    const signals = skin(w, 0)
    assert(detect(signals, 'R') && !detect(signals, 'L'))
    for (const t of signals) {
      const dot = (u: number[], v: number[]) => u.reduce((n, x, i) => n + x * v[i], 0)
      assert(Math.abs(dot(t.normal!, t.slip!)) < 0.002)
      assert(Math.abs(dot(t.normal!, t.shear!)) < 0.003 + 0.001 * Math.hypot(...t.shear!))
    }
  } finally {
    buffer.delete()
    w.free()
  }
})

test('the response uses the delivered tactile sample and can arrive too late', () => {
  for (const delay of [0, 1, 3, 6]) {
    const w = start(slipping(true, delay))
    const s = new Senses(w)
    let detected = -1
    try {
      for (let n = 1; n <= 300; n++) {
        w.step()
        s.sample(w)
        if (n <= delay) assert.equal(s.read(0).body, undefined)
        if (n < 240 || detected !== -1) continue
        const input = s.read(0)
        assert.equal(input.body?.tick, n - delay)
        const slip = detect(input.body!.touch, 'R')
        assert.equal(w.drive(0).goals.thumb_R.source === 'slip correction', slip)
        if (slip) detected = n
        assert(!JSON.stringify(input).match(/loose|world|controller|gaps|bodyid|fixture|p0_/))
      }
      assert.equal(detected, 246 + delay)
      assert.equal(w.at('loose0')[1] > 1.15, delay < 6)
    } finally {
      w.free()
    }
  }
})

test('a knock can arrive before the delayed body sample without triggering an early correction', () => {
  const s = slipping(true, 3)
  const u = structuredClone(s)
  u.disturbances = []
  const w = start(s)
  const other = start(u)
  const eyes = () => ({ png: 'occluded', width: 1, height: 1 })
  const a = new Senses(w, undefined, eyes)
  const b = new Senses(other, undefined, eyes)
  try {
    for (let n = 1; n <= 249; n++) {
      w.step()
      other.step()
      a.sample(w, eyes)
      b.sample(other, eyes)
      if(n>=245&&n<248) assert.deepEqual(a.read(0),b.read(0))
      if(n===248){
        const heard=a.read(0),quiet=b.read(0)
        assert(heard.sounds.some(e=>e.sound==='knock'&&e.tick===247))
        assert.equal(quiet.sounds.length,0)
        assert.deepEqual({...heard,sounds:[]},quiet)
        assert.equal(w.drive(0).goals.index_R.source,'grip')
      }
    }
    assert.notDeepEqual(a.read(0).body?.touch, b.read(0).body?.touch)
    assert.equal(w.drive(0).goals.index_R.source, 'slip correction')
    assert.equal(other.drive(0).goals.index_R.source, 'grip')
  } finally {
    w.free()
    other.free()
  }
})

test('restore pending touch and an active correction, then override or release the grip', () => {
  const w = start(slipping(true, 2))
  const s = new Senses(w)
  try {
    for (let t = 1; t <= 248; t++) {
      w.step()
      s.sample(w)
      if (t !== 246 && t !== 248) continue
      const tape = JSON.parse(JSON.stringify(w.save()))
      const copy = new PhysicalWorld(tape.fixture, tape)
      const listener = new Senses(copy, JSON.parse(JSON.stringify(s.save())))
      const ref = new PhysicalWorld(w.fixture, w.save())
      const r = new Senses(ref, s.save())
      try {
        for (let i = 0; i < 30; i++) {
          copy.step()
          listener.sample(copy)
          ref.step()
          r.sample(ref)
        }
        assert.deepEqual(copy.save(), ref.save())
        assert.deepEqual(listener.read(0), r.read(0))
        assert(copy.at('loose0')[1] > 1.16)
      } finally {
        copy.free()
        ref.free()
      }
      tape.grips[0].queue[0].tick++
      assert.throws(() => new PhysicalWorld(tape.fixture, tape), /grip history/)
    }
    assert(
      w.request(0, { kind: 'joint', joint: 'index_R', mode: 'effort', value: -0.05, duration: 2 }),
    )
    assert(w.drive(0).goals.index_R.manual)
    assert(w.cancel(w.commands.findIndex((c) => c.kind === 'grip')))
    assert.equal(w.drive(0).goals.thumb_R.source, 'posture')
    w.advance(70)
    assert(w.at('loose0')[1] < 1.07)
  } finally {
    w.free()
  }
})
