import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lift, start, trayPass } from '../src/content/physical.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { Senses, type Camera } from '../src/physical/senses.ts'
import { operator, type Pixel } from '../src/physical/operator.ts'

const recorded: Camera = (w, i) => ({ width: 1, height: 1, png: 'recording-' + i + '-' + w.tick })
function run(w: PhysicalWorld, s: Senses, n: number) {
  for (let i = 0; i < n; i++) {
    w.step()
    s.sample(w, recorded)
  }
}
test('images, touch, vestibular feedback, joint effort and private tickets have independent clocks', () => {
  const w = start(trayPass())
  try {
    const s = new Senses(w, undefined, recorded)
    const me = operator(w, s, 0),
      other = operator(w, s, 1)
    assert.equal(me.read().image, undefined)
    run(w, s, 2)
    assert.equal(me.read().image?.png, 'recording-0-0')
    assert.equal(me.read().body?.tick, 1)
    assert.equal(other.read().image, undefined)
    run(w, s, 199)
    const packet = me.read()
    assert.equal(packet.image?.tick, 190)
    assert.equal(other.read().image?.tick, 193)
    const b = packet.body!
    assert(b.touch.some((t) => t.segment === 'Thumb_R' && t.kPa > 10))
    assert(b.touch.some((t) => t.segment === 'Foot_L'))
    assert(b.impacts.some((h) => h.segment === 'Foot_L' && h.impulse[1] > 0.1))
    assert(b.impacts.some((h) => h.segment === 'Thumb_R' && h.peakN > 1))
    assert(Math.abs(Math.hypot(...b.specificForce) - 9.81) < 0.26)
    assert(b.up.every((dir, i) => Math.abs(dir * 9.81 - b.specificForce[i]) < 0.3))
    assert(Math.abs(b.angularVelocity[0]) < 0.1)
    assert.equal(b.joints.length, 38)
    assert(b.joints.some((j) => Math.abs(j.effort) > 0.1))
    assert(!JSON.stringify(packet).match(/p1_|loose|owner|fixture|gaps|turn|leaf0/))
    b.touch.length = 0
    assert(me.read().body!.touch.length > 0)
    const id = me.send({ kind: 'gaze', pitch: 0.35, yaw: 0, duration: 30 })
    assert.equal(id, 0)
    assert(!other.cancel(id!))
    assert(me.cancel(id!))
    assert.throws(() => s.sample(w))
  } finally {
    w.free()
  }
})
test('a voice is paced, attenuated and masked, and a listener restores mid-word', () => {
  for (const [loss, overlap, expected] of [
    [0, false, 'Stay '],
    [30, false, undefined],
    [0, true, undefined],
  ] as const) {
    const w = new PhysicalWorld({
      name: 'speech',
      people: [
        { x: 0, z: 0 },
        { x: -0.4, z: 2 },
        { x: 0.4, z: 2 },
      ],
      panels: loss ? [{ x: 0, y: 0, z: 1, width: 2, height: 2, depth: 0.08, loss }] : [],
    })
    try {
      for (const actor of overlap ? [1, 2] : [1])
        w.request(actor, { kind: 'speak', words: 'Stay here.', level: 59, duration: 100 })
      const s = new Senses(w, undefined, recorded)
      run(w, s, 17)
      const saved = w.save()
      const clone = new PhysicalWorld(w.fixture, saved)
      try {
        const c = new Senses(clone, JSON.parse(JSON.stringify(s.save())))
        run(w, s, 3)
        assert(!s.read(0).sounds.some((e) => e.words))
        run(w, s, 2)
        run(clone, c, 5)
        assert.deepEqual(s.read(0), c.read(0))
        const voice = s.read(0).sounds.find((e) => e.sound === 'voice')!
        assert.equal(voice.words, expected)
        assert.equal(!!voice.masked, overlap)
        assert.equal(voice.strength, loss ? 'faint' : 'clear')
        assert.equal(s.read(0).sounds.length, overlap ? 2 : 1)
      } finally {
        clone.free()
      }
    } finally {
      w.free()
    }
  }
})
test('a delayed pixel reaches toward the exposure without following a moving load', () => {
  const w = start(lift())
  try {
    const s = new Senses(w, undefined, recorded)
    let queries = 0
    const me = operator(w, s, 0, {
      at(actor, frame, uv) {
        queries++
        assert.equal(actor, 'p0')
        assert.equal(frame, 0)
        assert.deepEqual(uv, [0.5, 0.5])
        return { x: -0.17, y: 1.063, z: 0.39 }
      },
    })
    const p: Pixel = {
      kind: 'pixel',
      frame: 0,
      uv: [0.5, 0.5],
      offset: [0, 0.06, 0],
      side: 'R',
      duration: 35,
    }
    assert.equal(me.send(p), null)
    run(w, s, 4)
    assert.equal(me.send({ ...p, frame: 3 }), null)
    assert.equal(me.send(p, 266), 0)
    const c = w.commands.at(-1)!
    assert(c.kind === 'reach' && c.at === 270 && Math.abs(c.wrist[1] - 1.123) < 0.003)
    run(w, s, 266)
    assert(w.at('loose0')[1] > 1.18)
    assert.equal(w.drive(0).goals.shoulder_R.source, 'pixel')
    assert.equal(me.send(p), null)
    assert.equal(queries, 1)
    assert(!JSON.stringify(me.read()).includes('missing personal'))
  } finally {
    w.free()
  }
})
