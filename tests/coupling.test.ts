import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adult } from '../src/physical/human/body.ts'
import { rad } from '../src/physical/human/segments.ts'
import { JointLimits } from '../src/physical/human/limits.ts'
import { angles } from '../src/content/anatomy.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

const position = (w: PhysicalWorld, pose: Record<string, number>, fade = 39) => {
  for (const [joint, value] of Object.entries(pose))
    assert(w.request(0, { kind: 'joint', mode: 'position', joint, value, fade, duration: 180 }))
}
const torque = (w: PhysicalWorld, name: string) => {
  const axis = w.rigs[0].axes.find((a) => a.name === name)!
  return w.data.qfrc_applied[axis.v]
}
const angle = (w: PhysicalWorld, name: string) => w.joint('p0_' + name) / rad

// Compare joint motion with neither foot on the ground. End before impact.
// Gravity and the root's translation and rotation stay enabled.
function unloaded(visit: (w: PhysicalWorld) => void) {
  const w = new PhysicalWorld({
    name: 'No ground load',
    people: [adult({ elevation: 7 })],
    refine: false,
  })
  try {
    visit(w)
    assert(w.at('p0_Hips')[1] > 1.5)
    assert(w.data.qfrc_applied.slice(0, 6).every((t: number) => t === 0))
  } finally {
    w.free()
  }
}

test('hip flexion with a bent knee clears the abdomen until the spine also folds', () => {
  for (const bend of [0, 24])
    unloaded((w) => {
      position(w, { ...angles({ hip: bend ? 125 : 120, knee: 130 }, 'L'), bend: bend * rad })
      let peak = 0,
        depth = 0
      for (let t = 0; t < 59; t++) {
        w.step()
        for (const h of w.impacts) {
          const pair = [h.a, h.b].map((g) => w.names[w.model.geom_bodyid[g]])
          assert(pair.includes('p0_Thigh_L') && pair.includes('p0_Spine'))
          peak = Math.max(peak, h.peak)
          depth = Math.max(depth, h.depth)
        }
      }
      if (bend) {
        assert(peak > 50 && peak < 1600 && depth < 0.009)
        assert(angle(w, 'hip_L') < 124)
      } else {
        assert.equal(peak, 0)
        assert(Math.abs(angle(w, 'hip_L') - 120) < 1)
      }
    })
})

test('the length of the posterior muscles depends on both hip and knee angles', () => {
  for (const knee of [0, 30, 90])
    unloaded((w) => {
      position(w, angles({ hip: 126, knee }, 'L'))
      w.advance(59)
      assert(Math.abs(angle(w, 'hip_L') - Math.min(126, 84 + 0.78 * knee)) < 2)
      if (knee < 40) {
        assert(torque(w, 'hip_L') < -20)
        assert(torque(w, 'knee_L') > 15)
      } else assert(Math.abs(torque(w, 'knee_L')) < 0.1)
    })
})

test('passive leg forces cross the knee even when all motors are silent', () => {
  const sample = (hip: number, knee: number, ankle: number) => {
    const w = new PhysicalWorld({
      name: 'Passive',
      people: [adult({ elevation: 0.5, pose: angles({ hip, knee, ankle }, 'L') })],
    })
    try {
      assert(w.request(0, { kind: 'off', system: 'motors', duration: 2 }))
      w.step()
      assert(w.data.ctrl.every((u: number) => u === 0))
      return ['hip', 'knee', 'ankle'].map((n) => torque(w, n + '_L'))
    } finally {
      w.free()
    }
  }
  const extended = sample(0, 0, -13),
    flexed = sample(0, 35, -13)
  assert(extended[1] > 1 && extended[2] > flexed[2] + 3)
  const quad = sample(-10, 124, 0)
  assert(quad[0] > 5 && quad[1] < -5)
  const rear = sample(85, 5, 0)
  assert(rear[0] < -10 && rear[1] > 10)
})

test('relaxed fingers respond to wrist motion with no finger motor torques', () => {
  const names = ['index', 'middle', 'ring', 'little']
  const w = new PhysicalWorld({ name: 'Tenodesis', people: [adult()] })
  try {
    const free = w.rigs[0].axes.filter((a) =>
      ['Thumb', 'Index', 'Middle', 'Ring', 'Little', 'Palm'].includes(a.region!),
    )
    for (const a of free)
      assert(
        w.request(0, { kind: 'joint', joint: a.name, mode: 'effort', value: 0, duration: 400 }),
      )
    for (const wrist of [-60, 60, 0]) {
      position(w, angles({ elbow: 82, spread: 19, wrist }), 52)
      w.advance(90)
      assert(free.every((a) => w.data.actuator_force[a.u] === 0))
      assert(Math.abs(angle(w, 'wrist_R') - wrist) < 1)
      for (const [suffix, lo, hi] of [
        ['', 25, 62],
        ['PIP', 18, 68],
        ['Tip', 12, 31],
      ] as const) {
        const mean = (side: string) =>
          names.reduce((t, n) => t + angle(w, n + suffix + '_' + side), 0) / names.length
        const position = mean('L')
        assert(Math.abs(position - mean('R')) < 0.5)
        const expected = wrist < 0 ? hi : wrist > 0 ? lo : (lo + hi) / 2
        assert(Math.abs(position - expected) < 6, [suffix, position, expected].join(' '))
      }
    }
  } finally {
    w.free()
  }
})
test('on resuming a held position the initial target is the measured angle, never a torque or speed', () => {
  for (const mode of ['effort', 'velocity'] as const) {
    const w = new PhysicalWorld({ name: 'Resume', people: [adult()] })
    try {
      assert(w.request(0, { kind: 'joint', mode, joint: 'elbow_L', value: 2.4, duration: 180 }))
      w.advance(12)
      const before = w.joint('p0_elbow_L')
      position(w, angles({ elbow: 43 }, 'L'))
      assert(Math.abs(w.drive(0).goals.elbow_L.value - before) < 1e-7)
      w.advance(64)
      assert(Math.abs(angle(w, 'elbow_L') - 43) < 1)
    } finally {
      w.free()
    }
  }
})

test('a closed loop against a moving passive stop cannot supply work', () => {
  const w = new PhysicalWorld({ name: 'Passive work', people: [adult()] })
  try {
    // Sample just the passive moment field. Prescribe the coordinates
    // here, without stepping or involving gravity, contacts or motors.
    const axes = w.rigs[0].axes,
      d = w.data,
      limits = new JointLimits(axes, 1)
    const axis = (name: string) => axes.find((a) => a.name === name)!
    const rest = d.qpos.slice()
    d.ctrl.fill(0)
    const paths = [
      ['tibia_L', 'knee_L', -15, -9, 7, 18],
      ['tibia_R', 'knee_R', 6, 10, 7, 18],
      ['indexSpread_L', 'index_L', 8, 15, 63, 74],
      ['ringSpread_R', 'ring_R', -14, -9, 63, 74],
      ['deviate_L', 'wrist_L', 12, 18, 58, 68],
      ['hip_R', 'knee_R', 85, 96, 4, 16],
    ] as const
    for (const [joint, bend, lo, hi, a, b] of paths) {
      const across = axis(joint),
        flex = axis(bend)
      const corners = [
        [lo, a],
        [hi, a],
        [hi, b],
        [lo, b],
        [lo, a],
      ]
      const work = (secondsPerEdge: number) => {
        let joules = 0
        d.qpos.set(rest)
        d.qvel.fill(0)
        const count = 80
        for (let i = 1; i < corners.length; i++) {
          const [x, y] = corners[i - 1]
          const dx = (corners[i][0] - x) * rad,
            dy = (corners[i][1] - y) * rad
          d.qvel[across.v] = dx / secondsPerEdge
          d.qvel[flex.v] = dy / secondsPerEdge
          for (let j = 0; j < count; j++) {
            const t = (j + 0.5) / count
            d.qpos[across.q] = x * rad + t * dx
            d.qpos[flex.q] = y * rad + t * dy
            limits.apply(d)
            joules += (dx * d.qfrc_applied[across.v] + dy * d.qfrc_applied[flex.v]) / count
          }
        }
        return joules
      }
      for (let direction = 0; direction < 2; direction++) {
        // Conservative at zero speed, dissipative at finite speed.
        const slow = work(Infinity)
        const moving = work(0.25)
        assert(Math.abs(slow) < 0.00005 && moving < -0.00005, [joint, slow, moving].join(' '))
        corners.reverse()
      }
    }
  } finally {
    w.free()
  }
})
