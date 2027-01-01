import { test } from 'node:test'
import assert from 'node:assert/strict'
import { adult } from '../src/physical/human/body.ts'
import { rad, kg, mass } from '../src/physical/human/segments.ts'
import { angles, opposition, curl } from '../src/content/anatomy.ts'
import { mj } from '../src/physical/mj.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import type { Order } from '../src/physical/skills.ts'
import { Senses } from '../src/physical/senses.ts'
import { operator } from '../src/physical/operator.ts'
import { sides, sub, type Fixture } from '../src/physical/schema.ts'

const fixture = (overrides: Partial<Fixture> = {}): Fixture => ({
  name: 'Direct joint test',
  people: [adult()],
  ...overrides,
})
const rig = (run: (w: PhysicalWorld) => void, overrides: Partial<Fixture> = {}) => {
  const w = new PhysicalWorld(fixture(overrides))
  try {
    run(w)
  } finally {
    w.free()
  }
}
const near = (actual: number, expected: number, margin: number) => {
  assert(Math.abs(actual - expected) < margin, actual + ' vs ' + expected + ' ± ' + margin)
}
const degrees = (w: PhysicalWorld, name: string) => w.joint('p0_' + name) / rad
function move(w: PhysicalWorld, pose: Record<string, number>, fade = 36) {
  for (const [joint, value] of Object.entries(pose))
    assert(w.request(0, { kind: 'joint', joint, mode: 'position', value, fade, duration: 180 }))
}
const contacts = (w: PhysicalWorld) =>
  w.impacts.map((h) => ({
    pair: [h.a, h.b].map((g) => w.names[w.model.geom_bodyid[g]]),
    N: h.peak,
  }))
const self = (w: PhysicalWorld) =>
  contacts(w).filter((h) => h.pair.every((name) => name.startsWith('p0_')))

test('adult links have a consistent inertial budget, mirrored axes and a free pelvis', () => {
  for (const scale of [0.85, 1, 1.15])
    rig(
      (w) => {
        const r = w.rigs[0]
        assert.equal(r.axes.length, 126)
        assert.equal(w.model.nv, 6 + r.axes.length)
        assert.equal(new Set(r.axes.map((a) => a.name)).size, r.axes.length)
        near(r.weight / 9.81, 60 * scale ** 3, 1e-8)
        for (const [body, percent] of [
          ['Hand', mass.hand],
          ['Foot', mass.foot],
          ['Thigh', mass.thigh + mass.shin + mass.foot],
        ] as const)
          for (const s of sides)
            near(
              w.model.body_subtreemass[w.body('p0_' + body + '_' + s)],
              kg(percent) * scale ** 3,
              1e-8,
            )
        for (const a of r.axes) {
          assert(
            a.motion &&
              a.region &&
              a.speed! > 0 &&
              a.effort > 0 &&
              a.range[0] < a.rest &&
              a.rest < a.range[1],
          )
          near(Math.hypot(...a.direction), 1, 1e-12)
          if (!a.name.endsWith('_L')) continue
          const other = r.axes.find((b) => b.name === a.name.slice(0, -1) + 'R')!
          assert.deepEqual(a.range, other.range)
          for (let k = 0; k < 3; k++)
            near(a.direction[k], other.direction[k] * (k === 0 ? 1 : -1), 1e-10)
        }
        const start = w.at('p0_Hips')
        w.advance(90)
        assert(Math.hypot(...sub(start, w.at('p0_Hips'))) < 0.004)
        assert.deepEqual(self(w), [])
        for (const side of sides)
          assert(contacts(w).some((c) => c.pair.includes('p0_Foot_' + side) && c.N > 20))
        assert(w.data.qfrc_applied.slice(r.v, r.v + 6).every((x: number) => x === 0))
        assert.deepEqual(r.aid, [0, 0, 0])
      },
      { people: [adult({ scale })] },
    )
})

test('limb mass centres and radii scale with joint spacing on both sides', () => {
  const links = [
    // Proximal, distal, centre fraction and local X/Y/Z gyration fractions.
    ['UpperArm', 'Forearm', 0.5754, 0.26, 0.148, 0.278],
    ['Forearm', 'Hand', 0.4559, 0.257, 0.094, 0.261],
    ['Thigh', 'Shin', 0.3612, 0.364, 0.162, 0.369],
    ['Shin', 'Foot', 0.4416, 0.267, 0.093, 0.271],
  ] as const
  for (const scale of [0.85, 1, 1.15])
    rig(
      (w) => {
        const m = w.model
        for (const s of sides)
          for (const [proximal, distal, fraction, ...radii] of links) {
            const id = w.body('p0_' + proximal + '_' + s),
              next = w.body('p0_' + distal + '_' + s)
            const length = -m.body_pos[3 * next + 1]
            near(m.body_iquat[4 * id], 1, 1e-12)
            for (const [k, r] of radii.entries()) {
              near(m.body_ipos[3 * id + k], k === 1 ? -length * fraction : 0, 1e-12)
              near(m.body_inertia[3 * id + k], m.body_mass[id] * (length * r) ** 2, 1e-12)
            }
          }
        // Straight horizontal arms. Check gravitational torque before
        // motors or contacts act. The thumb faces up in this posture.
        mj.mj_step1(m, w.data)
        for (const s of sides) {
          const moment = (name: string) =>
            w.data.qfrc_bias[w.rigs[0].axes.find((a) => a.name === name + '_' + s)!.v]
          const gravity = 9.81 * scale ** 4
          const hand = kg(mass.hand) * 0.092 * 0.7474
          const elbow = hand + 0.246 * (kg(mass.hand) + kg(mass.forearm) * 0.4559)
          const shoulder = elbow + 0.29 * (kg(mass.hand) + kg(mass.forearm) + kg(mass.arm) * 0.5754)
          near(moment('wrist'), 0, 1e-9)
          near(moment('deviate'), hand * gravity, 0.005 * scale ** 4)
          near(moment('elbow'), (elbow * gravity) / Math.hypot(1, 0.048), 0.005 * scale ** 4)
          near(moment('shoulder'), shoulder * gravity, 0.005 * scale ** 4)
        }
      },
      { people: [adult({ scale, pose: angles({ shoulder: 90, spread: 0, elbow: 0 }) })] },
    )
})

test('a neutral arm has an inward palm, staggered knuckles and a forward, proximal thumb', () =>
  rig((w) => {
    for (const s of sides) {
      const at = (name: string) => w.at('p0_' + name + '_' + s)
      const tips = ['Index', 'Middle', 'Ring', 'Little'].map((n) => at(n + 'Tip'))
      for (const [i, tip] of tips.entries()) if (i) assert(tips[i - 1][2] > tip[2])
      assert(tips[1][1] < tips[0][1] && tips[0][1] < tips[3][1])
      assert(at('ThumbRay')[1] > at('Index')[1] + 0.05)
      assert(at('ThumbTip')[2] > tips[0][2])
      assert(Math.abs(at('ThumbTip')[0]) < Math.abs(at('Hand')[0]))
      near(Math.hypot(...sub(at('Middle'), at('Hand'))), 0.0924, 0.001)
      near(Math.hypot(...sub(at('Index'), at('Little'))), 0.056, 0.004)
    }
  }))

test('each thumb opposes each fingertip in isolation and then separates', () => {
  for (const [finger, pose] of Object.entries(opposition))
    rig((w) => {
      move(w, angles(pose), 42)
      w.advance(72)
      const hits = self(w)
      assert.equal(hits.length, 2, JSON.stringify(hits))
      for (const s of sides) {
        const touch = hits.find(
          (c) =>
            c.pair.includes('p0_ThumbTip_' + s) && c.pair.includes('p0_' + finger + 'Tip_' + s),
        )
        assert(touch && touch.N > 0.3 && touch.N < 4, JSON.stringify(hits))
        near(degrees(w, 'wrist_' + s), 0, 0.4)
      }
      for (let i = 0; i < w.commands.length; i++) assert(w.cancel(i))
      w.advance(40)
      assert.deepEqual(self(w), [])
    })
})

test('a full curl meets the palm without interlocking adjacent fingers', () =>
  rig((w) => {
    move(w, angles({ ...curl, littleCup: 11 }))
    w.advance(65)
    const hits = self(w)
    for (const side of sides)
      for (const finger of Object.keys(opposition)) {
        const base = ['Ring', 'Little'].includes(finger) ? finger + 'Ray' : 'Hand'
        assert(
          hits.some(
            (c) =>
              c.N > 0.1 &&
              c.pair.includes('p0_' + base + '_' + side) &&
              c.pair.includes('p0_' + finger + 'Tip_' + side),
          ),
          JSON.stringify(hits),
        )
      }
    assert(hits.every((c) => c.N < 40))
  }))

test('wrist flexion, deviation and forearm rotation are distinct and compound limits survive raw effort', () =>
  rig((w) => {
    move(w, angles({ elbow: 99, pronate: 68, shoulder: 14 }, 'L'))
    w.advance(62)
    near(degrees(w, 'elbow_L'), 99, 0.5)
    near(degrees(w, 'pronate_L'), 68, 0.5)
    near(degrees(w, 'wrist_L'), 0, 0.3)
    near(degrees(w, 'deviate_L'), 0, 0.3)
    move(w, angles({ wrist: 75, deviate: 20 }, 'L'))
    w.advance(52)
    const envelope = () => Math.hypot(degrees(w, 'wrist_L') / 75, degrees(w, 'deviate_L') / 20)
    near(envelope(), 1, 0.025)
    for (const joint of ['wrist_L', 'deviate_L'])
      assert(w.request(0, { kind: 'joint', joint, mode: 'effort', value: 1000, duration: 48 }))
    w.advance(32)
    assert(envelope() < 1.09)
    for (const a of w.rigs[0].axes) assert(Math.abs(w.data.actuator_force[a.u]) <= a.effort + 1e-7)
  }))

test('position hold resists the same palm load that bends a relaxed wrist', () => {
  for (const free of [false, true])
    rig((w) => {
      if (free)
        for (const joint of ['wrist_L', 'deviate_L'])
          assert(w.request(0, { kind: 'joint', joint, mode: 'effort', value: 0, duration: 60 }))
      w.disturb('p0_Hand_L', [-24, 0, 12], 16, 0, [0, -0.094, 0.008])
      w.advance(5)
      const bend = degrees(w, 'wrist_L')
      assert(free ? bend > 18 : bend < 4, String(bend))
      assert.equal(
        w.commands.some((c) => c.kind === 'grip' || c.kind === 'reach'),
        false,
      )
    })
})
test('the shoulder girdle moves, the arm stops against the chest and the feet support a shallow bend', () =>
  rig((w) => {
    const start = w.at('p0_UpperArm_R'),
      hip = w.at('p0_Hips')
    move(w, {
      ...angles({ shrug: 14, protract: 9 }, 'R'),
      ...angles({ spread: -26, shoulder: 35 }, 'L'),
    })
    w.advance(55)
    const end = w.at('p0_UpperArm_R')
    assert(end[1] - start[1] > 0.02 && end[2] - start[2] > 0.01)
    assert(self(w).some((c) => c.pair.includes('p0_Chest') && c.pair.includes('p0_UpperArm_L')))
    assert(degrees(w, 'spread_L') > -17)
    move(w, { ...angles({ hip: 19, knee: 33, ankle: -14 }), bend: 3 * rad, chestBend: 0.84 * rad })
    w.advance(55)
    assert(hip[1] - w.at('p0_Hips')[1] > 0.025)
    for (const s of sides) near(w.at('p0_Foot_' + s)[1], 0.075, 0.002)
  }))
test('rotation unlocks at the flexed knee, and the five toe chains are separately driven', () =>
  rig((w) => {
    move(w, angles({ tibia: 14, hallux: -37 }, 'L'))
    w.advance(48)
    const straight = degrees(w, 'tibia_L')
    assert(straight < 4)
    near(degrees(w, 'hallux_L'), -37, 1)
    near(degrees(w, 'second_L'), 0, 1)
    move(w, { ...angles({ hip: 19, knee: 33, ankle: -14 }), bend: 3 * rad, chestBend: 0.84 * rad })
    w.advance(52)
    assert(degrees(w, 'tibia_L') > straight + 3)
  }))
test('off removes all active moments, leaves passive tissue forces and allows a fall', () =>
  rig((w) => {
    assert(w.request(0, { kind: 'off', system: 'motors', duration: 150 }))
    w.advance(120)
    assert(w.data.ctrl.every((x: number) => x === 0))
    assert(w.data.qfrc_applied.slice(0, 6).every((x: number) => x === 0))
    assert(w.data.qfrc_applied.slice(6).some((x: number) => Math.abs(x) > 0.001))
    assert(w.at('p0_Head')[1] < 0.3)
    assert.equal(w.commands.length, 1)
  }))

test('the personal interface offers only supported controls, measures tip pressure and restores contact exactly', () =>
  rig((w) => {
    const senses = new Senses(w)
    const user = operator(w, senses, 0)
    assert.deepEqual(user.read().actions, ['joint', 'speak', 'off', 'cancel'])
    for (const order of [
      { kind: 'grip', side: 'R', strength: 1 },
      { kind: 'step', forward: 1, left: 0, turn: 0 },
      { kind: 'reach', side: 'R', wrist: [0, 0, 0] },
      { kind: 'sit', amount: 1 },
      { kind: 'off', system: 'balance' },
      { kind: 'gaze', pitch: 0, yaw: 1 },
    ] satisfies Order[])
      assert.equal(user.send({ ...order, duration: 10 }), null)
    assert(!w.commands.length)
    for (const [joint, value] of Object.entries(angles(opposition.Index, 'R')))
      assert.notEqual(
        user.send({ kind: 'joint', mode: 'position', joint, value, duration: 90, fade: 42 }),
        null,
      )
    for (let i = 0; i < 62; i++) {
      w.step()
      senses.sample(w)
    }
    const sample = user.read().body!
    assert.equal(sample.joints.length, 126)
    assert.equal(sample.tick, 61)
    const tips = sample.touch.filter((t) => t.segment.endsWith('Tip_R'))
    assert(tips.some((t) => t.segment === 'IndexTip_R' && t.kPa > 0.1 && t.slip && t.shear))
    assert(tips.some((t) => t.segment === 'ThumbTip_R' && t.newtons > 0.1))
    const saved = w.save(),
      replay = new PhysicalWorld(w.fixture, saved)
    try {
      const eyes = new Senses(replay, senses.save())
      for (let i = 0; i < 36; i++) {
        w.step()
        senses.sample(w)
        replay.step()
        eyes.sample(replay)
      }
      assert.deepEqual(w.save(), replay.save())
      assert.deepEqual(senses.read(0), eyes.read(0))
    } finally {
      replay.free()
    }
  }))
test('reject incompatible profiles, undersampling and impossible starting joint values', () => {
  for (const overrides of [
    { people: [adult({ pose: { wrist_L: 2 } })] },
    { people: [adult({ pose: { ghost: 0 } })] },
    { people: [{ ...adult(), balance: 'assisted' as const }] },
    { people: [adult({ scale: 0 })] },
    { substeps: 4 },
  ])
    assert.throws(() => new PhysicalWorld(fixture(overrides)), /adult/i)
})

test('the operator can inspect its own joint chain without a world pose, hidden state or writable handles', () => {
  const w = new PhysicalWorld(
    fixture({
      people: [
        adult({ x: -1, yaw: 0.5 }),
        adult({ x: 1, z: 1, yaw: -1, pose: angles({ elbow: 74 }, 'L') }),
        { x: 2, z: 0 },
      ],
    }),
  )
  try {
    const senses = new Senses(w)
    const a = operator(w, senses, 0),
      b = operator(w, senses, 1),
      old = operator(w, senses, 2)
    const map = a.joints()
    assert.deepEqual(map, b.joints())
    assert.equal(map.length, 126)
    assert.equal(old.joints().length, w.rigs[2].axes.length)
    assert(!old.joints().some((j) => j.name === 'indexPIP_R'))
    for (const axis of map) {
      assert.deepEqual(Object.keys(axis).sort(), [
        'child',
        'direction',
        'effort',
        'motion',
        'name',
        'offset',
        'parent',
        'range',
        'region',
        'rest',
        'speed',
      ])
      assert(!axis.child.startsWith('p0_') && !axis.parent.startsWith('p0_'))
    }
    const joint = map.find((j) => j.name === 'indexPIP_R')!
    assert.equal(joint.parent, 'Index_R')
    assert.equal(joint.child, 'IndexMid_R')
    near(joint.offset[1], -0.039, 0.00001)
    const original = b.joints()
    joint.range[1] = 0
    joint.direction[1] = 900
    joint.offset.fill(-10)
    assert.deepEqual(a.joints(), original)
    assert.equal(a.read().tick, 0)
    for (const control of [a, b])
      assert.equal(
        control.send({
          kind: 'joint',
          mode: 'position',
          joint: 'wrist_L',
          value: 30 * rad,
          duration: 80,
        }),
        0,
      )
    assert(a.cancel(0))
    w.advance(52)
    assert.deepEqual(b.joints(), original)
    near(w.joint('p0_wrist_L') / rad, 0, 0.5)
    near(w.joint('p1_wrist_L') / rad, 30, 0.5)
  } finally {
    w.free()
  }
})
