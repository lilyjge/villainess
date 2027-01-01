import { Resolution, factors } from './resolution.ts'
import { mj } from './mj.ts'
import { ContactMeter, applyLoads, type Pulse, type Impact, type Load } from './forces.ts'
import { build } from './room.ts'
import { balance, recover } from './balance.ts'
import { bounded, controls, gait, setpoint, type Command, type Request } from './skills.ts'
import { hz, xyz, yaw, zero, type Axis, type Vec, type Fixture } from './schema.ts'
import { clamp, angle } from '../core/plan.ts'
import type { MjModel, MjData } from '@mujoco/mujoco'
export type Motor = Axis & { j: number; q: number; v: number; u: number }
export type Rig = {
  axes: Motor[]
  root: number
  body: number
  head: number
  eye: number
  ear: number
  q: number
  v: number
  turn: number
  scale: number
  aid: Vec
  weight: number
  upper: number
  upperShare: number
  ankles: number[]
  feet: number[]
}
const stateMask = mj.mjtState.mjSTATE_INTEGRATION.value
const obj = mj.mjtObj
export const version = mj.mj_versionString()
const until = (c: Command) => Math.min(c.cancelled ?? Infinity, c.at + c.duration)
export type Tape = {
  contacts: Pulse[]
  impacts: Impact[]
  version: string
  fixture: Fixture
  commands: Command[]
  loads: Load[]
  tick: number
  substeps: number
  pairTimes?: [number, number][]
  headings: number[]
  sensors: number[]
  state: number[]
  gaps: string[]
}
export function rotation(array: ArrayLike<number>, index: number) {
  const i = index * 4
  return [array[i + 1], array[i + 2], array[i + 3], array[i]]
}
export class PhysicalWorld {
  readonly fixture: Fixture
  readonly spec: ReturnType<typeof build>
  readonly model: MjModel
  readonly data: MjData
  readonly rigs: Rig[] = []
  readonly bodies = new Map<string, number>()
  readonly names: string[] = []
  readonly geomNames: string[] = []
  readonly commands: Command[] = []
  readonly loads: Load[] = []
  readonly gaps: string[] = []
  private meter: ContactMeter
  private supportSites: Int32Array
  private supported: Uint8Array
  private resolution: Resolution
  substeps: number
  tick = 0
  contacts: Pulse[] = []
  impacts: Impact[] = []
  constructor(f: Fixture, tape?: Tape) {
    if (tape && (tape.version !== version || JSON.stringify(f) !== JSON.stringify(tape.fixture)))
      throw Error('Incompatible physical save')
    for (const p of f.people)
      if (p.balance !== undefined && !['assisted', 'off', 'joints'].includes(p.balance))
        throw Error('Unknown balance mode')
    this.fixture = structuredClone(f)
    this.spec = build(f)
    this.substeps = this.spec.substeps
    const m = (this.model = mj.MjModel.from_xml_string(this.spec.xml))
    const d = (this.data = new mj.MjData(m))
    this.meter = new ContactMeter(m)
    this.resolution = new Resolution(m, f)
    const id = (type: number, name: string) => {
      const i = mj.mj_name2id(m, type, name)
      if (i < 0) throw Error('Missing ' + name)
      return i
    }
    for (let i = 0; i < m.nbody; i++) {
      const name = mj.mj_id2name(m, obj.mjOBJ_BODY.value, i)
      this.names.push(name)
      this.bodies.set(name, i)
    }
    for (let i = 0; i < m.ngeom; i++) this.geomNames.push(mj.mj_id2name(m, obj.mjOBJ_GEOM.value, i))
    // Grounded posture is possible only at a sole, toe or seat in contact
    // with a fixed surface. Encode owner above three support bits for
    // left foot, right foot and seat. Zero is neither site nor fixed body.
    this.supported = new Uint8Array(f.people.length)
    this.supportSites = new Int32Array(m.ngeom)
    const bodyIds = m.geom_bodyid,
      welded = m.body_weldid
    for (let g = 0; g < m.ngeom; g++) {
      const id = bodyIds[g]
      const owner = this.names[id].match(/^p(\d+)_(Hips|Foot_[LR]|Toe_[LR])$/)
      const site = owner?.[2].endsWith('L') ? 1 : owner?.[2].endsWith('R') ? 2 : 4
      this.supportSites[g] = welded[id] === 0 ? -1 : owner ? Number(owner[1]) * 8 + site : 0
    }
    for (const [name, q] of this.spec.initial) {
      const j = id(obj.mjOBJ_JOINT.value, name)
      d.qpos[m.jnt_qposadr[j]] = q
    }
    f.objects?.forEach((p, i) => {
      if (p.fixed) return
      const j = id(obj.mjOBJ_JOINT.value, 'loose' + i)
      if (tape || (!p.velocity && !p.spin)) return
      const velocity = [...(p.velocity ?? zero()), ...(p.spin ?? zero())]
      if (
        (p.velocity && p.velocity.length !== 3) ||
        (p.spin && p.spin.length !== 3) ||
        !velocity.every(Number.isFinite)
      ) {
        this.free()
        throw Error('Invalid initial velocity')
      }
      d.qvel.set(velocity, m.jnt_dofadr[j])
    })
    f.people.forEach((p, i) => {
      const key = 'p' + i + '_'
      const joint = (name: string) => id(obj.mjOBJ_JOINT.value, key + name)
      const root = joint('root')
      const axes = this.spec.humans[i].axes.map((a) => {
        const j = joint(a.name),
          q = m.jnt_qposadr[j]
        d.qpos[q] = p.pose?.[a.name] ?? a.rest
        return { ...a, j, q, v: m.jnt_dofadr[j], u: id(obj.mjOBJ_ACTUATOR.value, key + a.name) }
      })
      const body = this.body(key + 'Hips')
      const upper = this.body(key + 'Spine')
      this.rigs.push({
        axes,
        root,
        body,
        head: this.body(key + 'Head'),
        eye: id(obj.mjOBJ_SITE.value, key + 'eye'),
        ear: id(obj.mjOBJ_SITE.value, key + 'ear'),
        q: m.jnt_qposadr[root],
        v: m.jnt_dofadr[root],
        turn: p.yaw ?? 0,
        scale: p.scale ?? 1,
        aid: zero(),
        weight: m.body_subtreemass[body] * 9.81,
        upper,
        upperShare: m.body_subtreemass[upper] / m.body_subtreemass[body],
        ankles: [joint('ankle_L'), joint('ankle_R')],
        feet: [this.body(key + 'Foot_L'), this.body(key + 'Foot_R')],
      })
    })
    if (tape) {
      if (
        !Number.isSafeInteger(tape.tick) ||
        tape.tick < 0 ||
        !factors.includes(tape.substeps / this.spec.substeps) ||
        tape.headings?.length !== this.rigs.length ||
        !tape.headings.every(Number.isFinite) ||
        !Array.isArray(tape.contacts) ||
        !Array.isArray(tape.impacts) ||
        tape.sensors?.length !== m.nsensordata ||
        !tape.sensors.every(Number.isFinite) ||
        tape.state.length !== mj.mj_stateSize(m, stateMask) ||
        !tape.state.every(Number.isFinite)
      ) {
        this.free()
        throw Error('Incompatible physical save')
      }
      this.contacts = structuredClone(tape.contacts)
      this.impacts = structuredClone(tape.impacts)
      this.commands.push(...structuredClone(tape.commands))
      this.loads.push(...structuredClone(tape.loads))
      this.gaps.push(...tape.gaps)
      this.tick = tape.tick
      this.setRate(tape.substeps)
      if (tape.pairTimes) {
        try {
          this.resolution.restore(m, tape.pairTimes)
        } catch (e) {
          this.free()
          throw e
        }
      }
      mj.mj_setState(m, d, tape.state, stateMask)
      d.sensordata.set(tape.sensors)
      d.actuator_force.set(d.ctrl)
      this.rigs.forEach((r, i) => {
        r.turn = tape.headings[i]
        r.aid = Array.from(d.qfrc_applied.slice(r.v + 3, r.v + 6)) as Vec
      })
    }
    this.sync()
  }
  get pairTimes() {
    return this.resolution.pairTimes
  }
  body(name: string) {
    const id = this.bodies.get(name)
    if (id === undefined) throw Error('Unknown body ' + name)
    return id
  }
  at(name: string) {
    return xyz(this.data.xpos, this.body(name))
  }
  orientation(name: string) {
    return rotation(this.data.xquat, this.body(name))
  }
  joint(name: string) {
    const id = mj.mj_name2id(this.model, obj.mjOBJ_JOINT.value, name)
    if (id < 0) throw Error('Unknown joint ' + name)
    return this.data.qpos[this.model.jnt_qposadr[id]] as number
  }
  request(actor: number, order: Request, at = this.tick) {
    const c: Command = { ...structuredClone(order), at, actor }
    delete c.cancelled
    const fail = (message: string) => {
      this.gaps.push('tick ' + this.tick + ' · ' + message)
      return false
    }
    const rig = this.rigs[actor]
    if (
      !Number.isSafeInteger(actor) ||
      !rig ||
      !Number.isSafeInteger(at + c.duration) ||
      (c.source !== undefined && typeof c.source !== 'string') ||
      !Number.isSafeInteger(at) ||
      at < this.tick ||
      !Number.isSafeInteger(c.duration) ||
      c.duration < 1 ||
      (c.fade !== undefined &&
        !(Number.isSafeInteger(c.fade) && c.fade >= 0 && c.fade <= c.duration))
    )
      return fail('invalid timing or actor')
    switch (c.kind) {
      case 'joint':
        if (
          !rig.axes.some((a) => a.name === c.joint) ||
          !['position', 'effort', 'velocity'].includes(c.mode) ||
          !Number.isFinite(c.value) ||
          (c.cap !== undefined && !(c.cap >= 0 && Number.isFinite(c.cap)))
        )
          return fail('unsupported axis or drive')
        break
      case 'step':
        if (
          ![c.left, c.forward, c.turn].every(Number.isFinite) ||
          Math.max(Math.abs(c.left), Math.abs(c.forward), Math.abs(c.turn)) > 5
        )
          return fail('unsupported stride')
        break
      case 'reach':
        if (
          !['L', 'R'].includes(c.side) ||
          !Array.isArray(c.wrist) ||
          c.wrist.length !== 3 ||
          !c.wrist.every(Number.isFinite)
        )
          return fail('invalid wrist')
        break
      case 'grip':
        if (
          !['L', 'R'].includes(c.side) ||
          !(Number.isFinite(c.strength) && c.strength >= 0 && c.strength <= 1)
        )
          return fail('invalid grip')
        break
      case 'gaze':
        if (![c.pitch, c.yaw].every(Number.isFinite)) return fail('invalid gaze')
        break
      case 'sit':
        if (!(Number.isFinite(c.amount) && c.amount >= 0 && c.amount <= 1))
          return fail('invalid posture')
        break
      case 'off':
        if (!['motors', 'balance', 'stride', 'recovery', 'posture'].includes(c.system))
          return fail('unknown controller')
        break
      case 'speak':
        if (!Number.isFinite(c.level) || typeof c.words !== 'string') return fail('invalid sound')
        break
      default:
        return fail('unsupported capability')
    }
    this.commands.push(c)
    return true
  }
  cancel(index: number) {
    const c = this.commands[index]
    if (!c || until(c) <= this.tick) return false
    c.cancelled = this.tick
    return true
  }
  active(actor: number) {
    return this.commands.filter(
      (c) => c.actor === actor && c.at <= this.tick && this.tick < until(c),
    )
  }
  drive(actor: number, delta = 0) {
    const rig = this.rigs[actor]
    // Accumulate only executed changes of heading. An expired, suspended,
    // or cancelled turn must not rotate the body after control returns.
    const active = this.active(actor)
    const step = active.findLast((c) => c.kind === 'step')
    const disabled = active.some(
      (c) => c.kind === 'off' && (c.system === 'stride' || c.system === 'motors'),
    )
    const scale =
      this.fixture.people[actor].balance === 'joints' &&
      !active.some((c) => c.kind === 'off' && c.system === 'balance')
        ? rig.scale
        : undefined
    const heading = step && !disabled ? rig.turn - gait(step, this.tick, scale).turn : rig.turn
    const drive = controls(rig.axes, active, this.tick + delta, heading, scale)
    if (this.fixture.people[actor].balance === 'off') drive.balance = false
    return drive
  }
  // Developer-only disturbance. The occupant interface never accepts body IDs.
  disturb(body: string, force: Vec, duration = 1, tick = this.tick, point?: Vec) {
    const vector = (a: Vec) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite)
    if (
      !this.bodies.has(body) ||
      !this.model.body_weldid[this.body(body)] ||
      !vector(force) ||
      (point !== undefined && !vector(point)) ||
      !Number.isSafeInteger(tick) ||
      !Number.isSafeInteger(tick + duration) ||
      tick < this.tick ||
      !Number.isSafeInteger(duration) ||
      duration < 1
    )
      throw Error('Bad disturbance')
    this.loads.push({
      tick,
      body,
      force: [...force],
      duration,
      ...(point ? { point: [...point] as Vec } : {}),
    })
  }
  cancelLoad(index: number) {
    const load = this.loads[index]
    if (!load || load.cancelled !== undefined || this.tick >= load.tick + load.duration)
      return false
    load.cancelled = this.tick
    return true
  }
  private sync() {
    // After integration we need the new transforms, centres and velocities for
    // queries, rays and cameras. Rebuilding the constraints here would discard
    // the solved contact list and repeat the next mj_step1 collision pass.
    mj.mj_fwdKinematics(this.model, this.data)
    mj.mj_comVel(this.model, this.data)
  }
  private setRate(count: number) {
    if (count === this.substeps) return
    const opt = this.model.opt
    opt.timestep = 1 / (hz * count)
    opt.delete()
    this.substeps = count
  }
  private ground() {
    const flags = this.supported,
      sites = this.supportSites
    flags.fill(0)
    let count = 0
    for (let i = 0, n = this.meter.count; i < n && count < flags.length; i++) {
      const c = this.meter.contact(i)
      const a = sites[c.geom1],
        b = sites[c.geom2]
      const support = a < 0 ? b : b < 0 ? a : 0
      const id = support >> 3
      const site = support & 7
      if (
        support > 0 &&
        !(flags[id] & site) &&
        c.dist <= 0 &&
        (a < 0 ? 1 : -1) * c.frame[1] > 0.5 &&
        !this.meter.separated(this.model, this.data, c.geom1, c.geom2)
      ) {
        const before = flags[id]
        flags[id] |= site
        if (this.fixture.people[id].balance === 'joints') {
          if ((before & 3) !== 3 && (flags[id] & 3) === 3) count++
        } else if (!before) count++
      }
    }
  }
  step() {
    const { model: m, data: d } = this
    // Legacy recovery uses pelvic speed. Joint mode also measures the
    // pelvis relative to the ankles to predict loss of balance.
    // Store its actual motor request so a restored step cannot fire twice.
    this.rigs.forEach((r, i) => {
      if (
        this.commands.some(
          (c) =>
            c.actor === i &&
            ((c.kind === 'step' && this.tick >= c.at && this.tick < until(c) + 42) ||
              (c.kind === 'sit' && c.at <= this.tick && this.tick < until(c))),
        )
      )
        return
      const drive = this.drive(i)
      if (!drive.recover) return
      if (drive.balance && this.fixture.people[i].balance === 'joints') {
        const request = recover(r, d, drive.target)
        if (request) this.request(i, request)
        return
      }
      const [vx, , vz] = yaw([d.qvel[r.v], 0, d.qvel[r.v + 2]], -drive.target)
      if (Math.hypot(vx, vz) > 0.52 && d.qpos[r.q + 1] > 0.82 * r.scale) {
        this.request(i, {
          kind: 'step',
          left: clamp(vx * 0.23, -0.14, 0.14),
          forward: clamp(vz * 0.26, -0.17, 0.17),
          turn: 0,
          duration: 38,
          source: 'recovery',
        })
      }
    })
    const drives = this.rigs.map((_, i) => this.drive(i))
    const next = this.rigs.map((_, i) => this.drive(i, 1))
    const active = this.loads.filter(
      (l) => l.tick <= this.tick && l.cancelled === undefined && this.tick < l.tick + l.duration,
    )
    const offCentre = active.some((l) => l.point)
    applyLoads(m, d, this.bodies, active)
    this.meter.begin()
    if (this.spec.refine) this.setRate(this.spec.substeps * this.resolution.factor(m, d))
    const dt = 1 / (hz * this.substeps)
    for (let n = 0; n < this.substeps; n++) {
      mj.mj_step1(m, d)
      if (offCentre && n > 0) applyLoads(m, d, this.bodies, active)
      try {
        this.meter.prepare(d, dt)
        this.ground()
        const velocity = d.qvel,
          q = d.qpos,
          bias = d.qfrc_bias,
          ctrl = d.ctrl,
          applied = d.qfrc_applied
        for (let i = 0; i < this.rigs.length; i++) {
          const r = this.rigs[i],
            drive = drives[i]
          for (const a of r.axes) {
            const g = drive.goals[a.name]
            const delta = next[i].goals[a.name].value - g.value
            const dv = g.mode === 'position' ? delta * hz : 0
            ctrl[a.u] = bounded(
              a,
              g,
              q[a.q] - (dv * n) / (hz * this.substeps),
              velocity[a.v] - dv,
              bias[a.v],
            )
          }
          // The external couple is exclusive to assisted mode. Other modes
          // leave all six generalized forces on the floating base at zero.
          const h = r.q + 3,
            w = q[h],
            x = q[h + 1],
            y = q[h + 2],
            z = q[h + 3]
          const pitch = 2 * (y * z - w * x),
            roll = 2 * (x * y + w * z)
          const heading = Math.atan2(2 * (x * z + w * y), 1 - 2 * (x * x + y * y))
          const up = 1 - 2 * (x * x + z * z)
          const error = [pitch, setpoint(angle(drive.target - heading)), -roll]
          const joints = this.fixture.people[i].balance === 'joints'
          const balancing = drive.balance && this.supported[i] && up > 0.62
          if (joints && balancing)
            balance(r, d, drive, next[i], error, this.supported[i] & 3, n / this.substeps)
          for (let j = 0; j < 3; j++) {
            const k = r.v + 3 + j
            r.aid[j] = applied[k] =
              !joints && balancing
                ? clamp(1550 * r.scale ** 4 * error[j] - 24 * r.scale ** 5 * velocity[k], -115, 115)
                : 0
          }
        }
        mj.mj_step2(m, d)
        this.meter.sample(m, d, n, n === this.substeps - 1, dt)
      } finally {
        this.meter.release()
      }
    }
    this.rigs.forEach((r, i) => {
      if (!this.active(i).some((c) => c.kind === 'off' && c.system === 'motors'))
        r.turn = next[i].target
    })
    this.contacts = this.meter.contacts
    this.impacts = this.meter.impacts
    this.tick++
    this.sync()
    if (Math.abs(d.time - this.tick / hz) > 0.00001)
      throw Error('Solver reset at tick ' + this.tick)
  }
  advance(n: number) {
    for (let i = 0; i < n; i++) this.step()
  }
  save(): Tape {
    const buffer = new mj.DoubleBuffer(mj.mj_stateSize(this.model, stateMask))
    mj.mj_getState(this.model, this.data, buffer, stateMask)
    const state = Array.from<number>(buffer.GetView())
    buffer.delete()
    return structuredClone({
      contacts: this.contacts,
      impacts: this.impacts,
      version,
      fixture: this.fixture,
      commands: this.commands,
      loads: this.loads,
      tick: this.tick,
      substeps: this.substeps,
      ...(this.pairTimes.length ? { pairTimes: this.pairTimes } : {}),
      state,
      headings: this.rigs.map((r) => r.turn),
      sensors: Array.from<number>(this.data.sensordata),
      gaps: this.gaps,
    })
  }
  free() {
    this.data.delete()
    this.model.delete()
  }
}
