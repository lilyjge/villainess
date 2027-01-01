import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  dexterity,
  handoff,
  clearance,
  glance,
  detail,
  slipping,
} from '../src/content/manipulation.ts'
import { compareHands, graspStudies } from '../src/content/grasp.ts'
import { start, lift } from '../src/content/physical.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { support } from '../src/physical/contact.ts'
import { digits, flexion } from '../src/physical/hand.ts'
import { sides } from '../src/physical/schema.ts'
import { open, Playback } from '../src/lab/playback.ts'

test('grouped and individual hands receive identical inputs without requiring a pinch', () => {
  for (let i = 0; i < graspStudies.length; i += 2) {
    const a = graspStudies[i]
    const b = graspStudies[i + 1]
    assert.deepEqual(a.commands, b.commands)
    assert.deepEqual(a.fixture.objects, b.fixture.objects)
    assert.deepEqual(a.fixture.tables, b.fixture.tables)
    assert(!a.commands.some((c) => c.kind === 'grip' && c.pinch))
    assert.equal(a.fixture.people[0].fingers, false)
    assert.equal(b.fixture.people[0].fingers, true)
    assert.deepEqual({ ...a.fixture.people[0], fingers: true }, b.fixture.people[0])
  }
})

test('bringing the wrist close clears the desk edge before descending', () => {
  for (const close of [false, true]) {
    const w = start(compareHands('block', true, close))
    try {
      let peak = 0
      for (let i = 0; i < 90; i++) {
        w.step()
        for (const hit of w.impacts) {
          const pair = [hit.a, hit.b].map((g) => w.names[w.model.geom_bodyid[g]])
          if (
            pair.includes('world') &&
            pair.some((name) => /p0_(Index|Middle|Ring|Little|Thumb)/.test(name))
          )
            peak = Math.max(peak, hit.peak)
        }
      }
      if (close) assert.equal(peak, 0)
      else assert(peak > 100)
    } finally {
      w.free()
    }
  }
})

test('the full hand has independent spread, curl and tip drives, with the original mass budget', (t) => {
  const w = new PhysicalWorld({
    name: 'Two hands',
    people: [
      { x: 0, z: 0, ...detail },
      { x: 2, z: 0 },
    ],
  })
  t.after(() => w.free())
  const [r, other] = w.rigs
  assert.equal(r.axes.length, 66)
  assert.equal(other.axes.length, 38)
  assert(Math.abs(r.weight - other.weight) < 1e-9)
  assert.equal(w.model.neq, 0)
  for (const side of sides) {
    assert(w.request(0, { kind: 'grip', strength: 0.65, side, duration: 300 }))
    for (const digit of digits)
      for (const part of ['Spread', '', 'Tip']) {
        const joint = flexion(digit) + part + '_' + side
        const axis = r.axes.find((a) => a.name === joint)!
        assert(axis && axis.range[0] < axis.range[1])
        const before = w.joint('p0_' + joint)
        assert(
          w.request(0, { kind: 'joint', joint, mode: 'effort', value: -2, cap: 0.05, duration: 3 }),
        )
        w.advance(3)
        assert.equal(w.data.ctrl[axis.u], -0.05)
        assert.notEqual(w.joint('p0_' + joint), before)
      }
  }
  assert(!w.request(1, { kind: 'grip', side: 'R', strength: 1, pinch: true, duration: 10 }))
  assert(
    !w.request(1, { kind: 'joint', joint: 'little_L', mode: 'position', value: 0.3, duration: 10 }),
  )
  assert(
    !w.request(0, {
      kind: 'grip',
      side: 'R',
      strength: 0.2,
      pinch: 'test' as unknown as boolean,
      duration: 10,
    }),
  )
  assert.equal(w.gaps.length, 3)
})

test('a real pinch, a rotating shaft and a pair of independent sticks can all leave the desk', () => {
  for (const task of ['pinch', 'brush', 'pair'] as const) {
    const s = dexterity(task)
    const w = start(s)
    try {
      w.advance(244)
      const initial = w.orientation('loose0')
      w.advance(71)
      for (const [i, item] of s.fixture.objects!.entries()) {
        assert(w.at('loose' + i)[1] > item.at[1] + 0.12)
        assert(support(w, i).some((k) => k.startsWith('p0_')))
      }
      if (task === 'brush') {
        const q = w.orientation('loose0')
        assert(Math.abs(initial.reduce((sum, x, j) => sum + x * q[j], 0)) < Math.cos(0.35 / 2))
      }
      if (task === 'pinch') {
        const fingers = w.contacts.flatMap((c) =>
          [c.a, c.b].map((g) => w.names[w.model.geom_bodyid[g]]),
        )
        assert(
          fingers.some((k) => k.startsWith('p0_Thumb')) &&
            fingers.some((k) => k.startsWith('p0_Index')),
        )
        assert(!fingers.some((k) => k.match(/^p0_(Ring|Middle|Little)/)))
      }
      w.advance(s.duration - w.tick)
      for (const [i, item] of s.fixture.objects!.entries())
        assert(w.at('loose' + i)[1] < item.at[1] + 0.01)
    } finally {
      w.free()
    }
  }
})

test('a different approach lets the shorter body reach over the same edge', () => {
  for (const high of [false, true]) {
    const w = start(clearance(high))
    try {
      w.advance(260)
      assert(w.at('loose0')[1] > 1.16)
      assert.equal(
        w.commands.some((c) => c.actor === 1 && c.source === 'recovery'),
        !high,
      )
      assert.equal(w.at('loose1')[1] > 1.15, high)
    } finally {
      w.free()
    }
  }
})

test('a recipient takes a real load through the rails only if her grip arrives before release', () => {
  for (const late of [false, true]) {
    const w = start(handoff(late))
    try {
      w.advance(201)
      if (!late)
        for (const i of [0, 1]) assert(support(w, 0).some((k) => k.startsWith('p' + i + '_')))
      w.advance(68)
      assert.equal(w.at('loose1')[1] > 1.1, !late)
      assert.equal(
        support(w, 0).some((k) => k.startsWith('p1_')),
        !late,
      )
    } finally {
      w.free()
    }
  }
})

test('free eye rotation moves the gaze frame relative to a stationary head', () => {
  const w = start(glance())
  try {
    w.advance(65)
    const head = w.orientation('p0_Head')
    assert(w.joint('p0_eyeYaw') > 0.45)
    assert(w.orientation('p0_Eyes')[1] > 0.21)
    w.advance(72)
    assert(w.joint('p0_eyeYaw') < -0.45)
    assert(w.orientation('p0_Eyes')[1] < -0.21)
    assert(Math.hypot(...w.orientation('p0_Head').map((x, i) => x - head[i])) < 0.01)
    w.advance(73)
    assert(w.joint('p0_eyePitch') > 0.26)
  } finally {
    w.free()
  }
})

test('the lab can change anatomy, preserve a missing axis in the log and replay an edited grasp', () => {
  const fixed = new Playback(dexterity(), { fingers: false })
  try {
    assert(fixed.w.gaps.some((g) => g.includes('independent fingers')))
    assert(fixed.w.commands.some((c) => c.kind === 'reach'))
    fixed.advance(276)
    assert(fixed.w.at('loose0')[1] < 1.02)
  } finally {
    fixed.free()
  }
  const p = new Playback(lift(), {
    fingers: true,
    eyes: true,
    balance: 'joints',
    senseDelay: 3,
    tighten: true,
  })
  try {
    p.advance(167)
    assert(
      p.send(0, { kind: 'joint', joint: 'ringTip_R', mode: 'position', value: 0.17, duration: 28 }),
    )
    p.advance(75)
    const tape = JSON.parse(JSON.stringify(p.archive()))
    const replay = open(tape)
    try {
      assert.deepEqual(replay.archive(), p.archive())
      replay.seek(39)
      replay.seek(242)
      assert.deepEqual(replay.senses.read(0), p.senses.read(0))
    } finally {
      replay.free()
    }
  } finally {
    p.free()
  }
  for (const settings of [
    { senseDelay: -1 },
    { senseDelay: 13 },
    { senseDelay: 1.5 },
    { eyes: 'yes' },
  ])
    assert.throws(() => new Playback(slipping(), settings as never), /Invalid/)
})
