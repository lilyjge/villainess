import { mj } from './mj.ts'
import type { Bond, Fixture } from './schema.ts'
import type { MjData } from '@mujoco/mujoco'

// Only explicitly authored seams have a constraint. This never binds a
// hand, infers ownership or constrains the pieces after separation.
export function seams(f: Fixture) {
  if (!f.bonds?.length) return ''
  const distinct = new Set<string>()
  const tags = f.bonds.map(({ a, b, limitN }, i) => {
    const key = [a, b].sort((x, y) => x - y).join(',')
    if (
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      a === b ||
      !f.objects?.[a] ||
      !f.objects[b] ||
      (f.objects[a].fixed && f.objects[b].fixed) ||
      !(Number.isFinite(limitN) && limitN > 0) ||
      distinct.has(key)
    )
      throw Error('Invalid bond')
    distinct.add(key)
    return `<weld name="seam${i}" body1="loose${a}" body2="loose${b}" solref=".004 1" solimp=".97 .99 .001"/>`
  })
  return '<equality>' + tags.join('') + '</equality>'
}

export type Seam = { peak: number; broken?: { tick: number; step: number; steps: number } }
export class Bonds {
  readonly joints: Bond[]
  readonly state: Seam[]
  constructor(joints: Bond[]) {
    this.joints = joints
    this.state = joints.map(() => ({ peak: 0 }))
  }
  // A MuJoCo weld has three translational rows followed by three
  // rotational rows. Use only the norm of the reaction in N. The failed
  // seam takes its last impulse this substep, then stays disabled.
  solve(d: MjData, tick: number, step: number, steps: number) {
    const kind = d.efc_type,
      id = d.efc_id,
      force = d.efc_force,
      active = d.eq_active
    for (let i = 0; i < d.nefc && kind[i] === mj.mjtConstraint.mjCNSTR_EQUALITY.value; i += 6) {
      const index = id[i]
      const value = Math.hypot(force[i], force[i + 1], force[i + 2])
      const seam = this.state[index]
      seam.peak = Math.max(seam.peak, value)
      if (value > this.joints[index].limitN) {
        active[index] = 0
        seam.broken = { tick, step, steps }
      }
    }
  }
  restore(saved: Seam[] | undefined, tick: number, d: MjData) {
    const invalid = () => {
      throw Error('Incompatible seam history')
    }
    if (!Array.isArray(saved) || saved.length !== this.joints.length) return invalid()
    for (let i = 0; i < this.joints.length; i++) {
      const rec = saved[i],
        event = rec?.broken
      if (
        !rec ||
        !Number.isFinite(rec.peak) ||
        rec.peak < 0 ||
        rec.peak > this.joints[i].limitN !== !!event ||
        d.eq_active[i] !== (event ? 0 : 1)
      )
        return invalid()
      if (
        event !== undefined &&
        (!event ||
          !Number.isSafeInteger(event.tick) ||
          event.tick < 1 ||
          event.tick > tick ||
          !Number.isInteger(event.step) ||
          !Number.isInteger(event.steps) ||
          event.steps < 1 ||
          event.step < 1 ||
          event.step > event.steps)
      )
        return invalid()
      this.state[i] = structuredClone(rec)
    }
  }
}
