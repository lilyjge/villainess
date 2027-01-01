import type { MjData } from '@mujoco/mujoco'
import { clamp } from '../../core/plan.ts'
import { sides } from '../schema.ts'
import type { Motor } from '../world.ts'
import type { Goals } from '../skills.ts'
import { rays } from './hand.ts'
import { rad } from './segments.ts'

// Passive mechanics always act on the solver's generalized forces. Projecting
// position *requests* improves the servo's behaviour at a compound stop, but
// external loads, raw efforts and a limp body see the same soft resistance.
type Force = (q: Float64Array, v: Float64Array, tau: Float64Array) => void
type Project = (goals: Goals) => void
export class JointLimits {
  private passive: Force[] = []
  private project: Project[] = []
  private axes: Motor[]
  constructor(axes: Motor[], scale: number) {
    this.axes = axes
    const map = new Map(axes.map((a) => [a.name, a]))
    const byName = (name: string) => map.get(name)!
    const stiffness = scale ** 4,
      viscosity = scale ** 4.5
    // Normalised, asymmetric ellipse. Both axes resist at a diagonal.
    const ellipse = (a: Motor, b: Motor, k: number, d: number) => {
      const bound = (axis: Motor, x: number) => (x < 0 ? -axis.range[0] : axis.range[1])
      this.project.push((goals) => {
        const u = goals[a.name],
          w = goals[b.name]
        if (u.mode !== 'position' || w.mode !== 'position') return
        const r = Math.hypot(u.value / bound(a, u.value), w.value / bound(b, w.value))
        if (r > 1) {
          u.value /= r
          w.value /= r
        }
      })
      this.passive.push((q, v, tau) => {
        const u = q[a.q],
          w = q[b.q],
          A = bound(a, u),
          B = bound(b, w)
        const sq = (u / A) ** 2 + (w / B) ** 2
        if (sq <= 1) return
        const r = Math.sqrt(sq),
          dx = u / (A * A * r),
          dy = w / (B * B * r)
        const stretch = Math.min(0.35, r - 1)
        const t = k * stiffness * stretch + d * viscosity * Math.max(0, dx * v[a.v] + dy * v[b.v])
        tau[a.v] -= t * dx
        tau[b.v] -= t * dy
      })
    }
    // Restrict side motion as the ligaments tighten. The permitted fraction
    // depends on the *measured* bend, even when a contact prevents flexion.
    const dependent = (
      axis: Motor,
      bend: Motor,
      straight: number,
      bent: number,
      fullBend: number,
      k: number,
      d: number,
    ) => {
      const slope = (bent - straight) / fullBend
      const portion = (q: number) => straight + slope * clamp(q, 0, fullBend)
      this.project.push((goals) => {
        const g = goals[axis.name],
          b = goals[bend.name]
        if (g.mode !== 'position' || b.mode !== 'position') return
        const f = portion(b.value)
        g.value = clamp(g.value, axis.range[0] * f, axis.range[1] * f)
      })
      this.passive.push((q, v, tau) => {
        const angle = q[axis.q],
          flexion = q[bend.q],
          bound = angle < 0 ? axis.range[0] : axis.range[1]
        const delta = angle - bound * portion(flexion)
        if (delta * bound <= 0) return
        // The stop moves with flexion. Use the gradient of that same
        // deflection on BOTH axes, or cycling the bend while pressing on
        // the stop can generate work without any motor input.
        const gradient = flexion > 0 && flexion < fullBend ? bound * slope : 0
        const speed = v[axis.v] - gradient * v[bend.v]
        const t = k * stiffness * delta + d * viscosity * speed
        tau[axis.v] -= t
        tau[bend.v] += gradient * t
      })
    }
    // Two-joint elastic paths in the sagittal plane. Only tension acts.
    // Use the same signed moment arms for elongation and for returning
    // torques to BOTH joints. Motion that shortens a path can unload it.
    const tendon = (
      a: Motor,
      b: Motor,
      armA: number,
      armB: number,
      slackDeg: number,
      k: number,
      d: number,
    ) => {
      const slack = slackDeg * rad
      this.passive.push((q, v, tau) => {
        const stretch = armA * q[a.q] + armB * q[b.q] - slack
        if (stretch <= 0) return
        const speed = armA * v[a.v] + armB * v[b.v]
        const tension = stretch * Math.max(0, k * stiffness * stretch + d * viscosity * speed)
        tau[a.v] -= armA * tension
        tau[b.v] -= armB * tension
      })
    }
    ellipse(byName('bend'), byName('lean'), 170, 4)
    ellipse(byName('chestBend'), byName('chestLean'), 85, 2.5)
    ellipse(byName('neckBend'), byName('neckLean'), 32, 0.65)
    ellipse(byName('pitch'), byName('tilt'), 12, 0.16)
    ellipse(byName('eyeYaw'), byName('eyePitch'), 0.22, 0.001)
    for (const side of sides) {
      const joint = (n: string) => byName(n + '_' + side)
      ellipse(joint('wrist'), joint('deviate'), 150, 0.5)
      ellipse(joint('hip'), joint('hipRoll'), 238, 5)
      ellipse(joint('ankle'), joint('ankleRoll'), 49, 1.35)
      ellipse(joint('shoulder'), joint('spread'), 171, 3.5)
      ellipse(joint('shrug'), joint('protract'), 53, 0.88)
      dependent(joint('tibia'), joint('knee'), 0.11, 1, 65 * rad, 660, 3.5)
      // Hamstrings, rectus femoris and gastrocnemius. Angles, moment
      // arms and stiffnesses describe this one surrogate.
      const hip = joint('hip'),
        knee = joint('knee'),
        ankle = joint('ankle')
      tendon(hip, knee, 1, -0.78, 64, 355, 12)
      tendon(knee, hip, 1, -0.91, 106, 125, 8)
      tendon(ankle, knee, -1, -0.38, 5, 366, 10)
      // Ease an ordinary position request into the hamstring resistance.
      // Raw torque, recoil and impacts still go through the physical path.
      this.project.push((goals) => {
        const h = goals[hip.name],
          k = goals[knee.name]
        if (h.mode === 'position' && k.mode === 'position')
          h.value = Math.min(h.value, 84 * rad + 0.78 * k.value)
      })
      // Approximate extrinsic flexor/extensor tension as a spring across
      // the wrist and one digit axis. Virtual work returns the reaction to
      // the wrist. These are torques, never angles written into the pose.
      const wrist = joint('wrist')
      const path = (digit: Motor, degrees: number, ratio: number, k: number, d: number) => {
        const zero = degrees * rad
        this.passive.push((q, v, tau) => {
          const stretch = q[digit.q] + ratio * q[wrist.q] - zero
          const rate = v[digit.v] + ratio * v[wrist.v]
          const t = k * stiffness * stretch + d * viscosity * rate
          tau[digit.v] -= t
          tau[wrist.v] -= ratio * t
        })
      }
      // Without small restoring moments the released palm folds to a
      // stop and the thumb can fall across the entire palm under gravity.
      path(joint('thumbOppose'), 14, 0, 0.096, 0.006)
      path(joint('thumbLift'), 11, 0, 0.105, 0.006)
      path(joint('thumbBase'), 1, 0, 0.12, 0.006)
      path(joint('thumbSpread'), 1, 0, 0.078, 0.003)
      path(joint('thumb'), 16, 0.1, 0.066, 0.003)
      path(joint('thumbTip'), 15, 0.14, 0.036, 0.0019)
      path(joint('ringCup'), 2, 0, 0.095, 0.008)
      path(joint('littleCup'), 5, 0, 0.095, 0.008)
      for (const ray of rays) {
        const name = ray.name.toLowerCase()
        dependent(joint(name + 'Spread'), joint(name), 1, 0.19, 86 * rad, 6, 0.02)
        const mid = joint(name + 'PIP'),
          tip = joint(name + 'Tip')
        const stagger =
          ray.name === 'Index' ? -5 : ray.name === 'Middle' ? -2 : ray.name === 'Ring' ? 2 : 5
        path(joint(name + 'Spread'), ray.fan * 0.55, 0, 0.061, 0.004)
        path(joint(name), 45 + stagger, 0.3, 0.066, 0.005)
        path(mid, 44.5 + stagger, 0.425, 0.045, 0.0023)
        path(tip, 21.5 + stagger * 0.5, 0.158, 0.022, 0.0011)
        // A compliant extensor linkage, not a gear. Either joint can still
        // be driven or blocked independently of the other.
        this.passive.push((q, v, tau) => {
          const ratio = 0.65
          const difference = q[tip.q] - ratio * q[mid.q]
          const t =
            0.2 * stiffness * (difference - clamp(difference, -13 * rad, 3 * rad)) +
            0.0016 * viscosity * (v[tip.v] - ratio * v[mid.v])
          tau[tip.v] -= t
          tau[mid.v] += ratio * t
        })
      }
      // Thumb opposition involves rotation about the metacarpal as it
      // abducts and flexes. Resist pure spin with the ray fully extended.
      const roll = joint('thumbOppose'),
        flex = joint('thumbBase'),
        lift = joint('thumbLift')
      this.passive.push((q, v, tau) => {
        const offset = q[roll.q] - 0.76 * q[flex.q] - 0.83 * q[lift.q] - 5 * rad
        const stretch = offset - clamp(offset, -18 * rad, 18 * rad)
        if (!stretch) return
        const t =
          2.5 * stiffness * stretch +
          0.012 * viscosity * (v[roll.v] - 0.76 * v[flex.v] - 0.83 * v[lift.v])
        tau[roll.v] -= t
        tau[flex.v] += 0.76 * t
        tau[lift.v] += 0.83 * t
      })
    }
  }

  constrain(goals: Goals) {
    for (const a of this.axes) {
      const g = goals[a.name]
      if (g.mode === 'position') g.value = clamp(g.value, ...a.range)
      if (g.mode === 'velocity') g.value = clamp(g.value, -a.speed!, a.speed!)
    }
    for (const project of this.project) project(goals)
  }
  apply(d: MjData) {
    const q = d.qpos,
      v = d.qvel,
      ctrl = d.ctrl,
      tau = d.qfrc_applied
    for (const a of this.axes) {
      const speed = v[a.v]
      // Decreasing active force during shortening. Opposing forces and
      // impacts may still accelerate a limb beyond the unloaded motor speed.
      if (ctrl[a.u] * speed > 0) {
        const cap = a.effort * clamp(1 - Math.abs(speed) / a.speed!, 0, 1)
        ctrl[a.u] = clamp(ctrl[a.u], -cap, cap)
      }
      const u = q[a.q],
        limit = u < 0 ? -a.range[0] : a.range[1]
      const end = clamp((Math.abs(u) / limit - 0.82) / 0.18, 0, 1)
      tau[a.v] = -Math.sign(u) * a.effort * 0.18 * end * end
    }
    for (const force of this.passive) force(q, v, tau)
  }
}
