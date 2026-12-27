import R from '@dimforge/rapier3d-compat'
import { advanceSurface } from '../world/kinematics.ts'
import {
  armKg,
  baseKg,
  g,
  kick,
  length,
  pad,
  room,
  rapierSettings,
  setup,
  size,
  thickness,
  type Solver,
  type Trial,
} from './fixture.ts'
await R.init()
export const rapierVersion = R.version()
const zero = { x: 0, y: 0, z: 0 }
const box = ([x, y, z]: readonly number[]) => R.ColliderDesc.cuboid(x / 2, y / 2, z / 2)
export function rapier(t: Trial, dt: number, driven: boolean, state?: number[]): Solver {
  const { x, y, z, kg, mu, pivot } = setup(t)
  let world = new R.World({ x: 0, y: -g, z: 0 })
  world.timestep = dt
  Object.assign(world.integrationParameters, rapierSettings)
  // Isolate solver sensitivity on the elastic drop. Keep all failures
  // from the original small-steps configuration for comparison.
  if (t.standardPgs) world.switchToStandardPgsSolver()
  const queue = new R.EventQueue(true)
  for (const item of room)
    world.createCollider(
      box(item.size)
        .setTranslation(item.at[0], item.at[1], item.at[2])
        .setFriction(mu)
        .setRestitution(t.elastic ? 0.55 : 0),
    )
  const dynamic = () => R.RigidBodyDesc.dynamic().setCanSleep(false)
  const load = t.pendulum
    ? undefined
    : world.createRigidBody((t.stop ? R.RigidBodyDesc.fixed() : dynamic()).setTranslation(x, y, z))
  if (load)
    world.createCollider(
      box(size)
        .setMass(kg)
        .setFriction(mu)
        .setRestitution(t.elastic ? 0.55 : 0),
      load,
    )

  const base = world.createRigidBody(
    (t.mobile
      ? dynamic().enabledTranslations(true, false, false).lockRotations().setAdditionalMass(baseKg)
      : R.RigidBodyDesc.fixed()
    ).setTranslation(0, pivot, 0),
  )
  const target = { at: { x: 0, y: pivot, z: length }, q: { x: 0, y: 0, z: 0, w: 1 } }
  let prescribed: R.RigidBody | undefined
  const tip = R.ColliderDesc.ball(pad)
    .setDensity(0)
    .setFriction(0)
    .setFrictionCombineRule(R.CoefficientCombineRule.Min)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS)
  let beam: R.RigidBody | undefined, tipHandle: number | undefined
  if (driven) {
    prescribed = world.createRigidBody(
      R.RigidBodyDesc.kinematicPositionBased().setTranslation(0, pivot, length),
    )
    tipHandle = world.createCollider(tip, prescribed).handle
  } else if (!t.drop) {
    const half = length / 2
    const anchor = t.pendulum ? { x: 0, y: half, z: 0 } : { x: 0, y: 0, z: -half }
    const axis = t.pendulum ? { x: 1, y: 0, z: 0 } : { x: 0, y: 1, z: 0 }
    beam = world.createRigidBody(dynamic().setTranslation(0, pivot - anchor.y, -anchor.z))
    const dims = t.pendulum ? [thickness, length, thickness] : [thickness, thickness, length]
    world.createCollider(box(dims).setMass(armKg).setCollisionGroups(0), beam)
    if (t.pendulum) {
      beam.setAngvel({ x: kick, y: 0, z: 0 }, true)
      beam.setLinvel({ x: 0, y: 0, z: -half * kick }, true)
    } else tipHandle = world.createCollider(tip.setTranslation(0, 0, half), beam).handle
    world.createImpulseJoint(R.JointData.revolute(zero, anchor, axis), base, beam, true)
  }
  if (state) {
    world.free()
    world = R.World.restoreSnapshot(Uint8Array.from(state.slice(2)))
  }
  const body = load && world.getRigidBody(load.handle)
  const rod = beam && world.getRigidBody(beam.handle)
  const carriage = world.getRigidBody(base.handle)
  const driver = prescribed && world.getRigidBody(prescribed.handle)
  let angle = state?.[0] ?? 0,
    omega = state?.[1] ?? 0
  return {
    read() {
      const p = body?.translation() ?? { x, y, z },
        r = body?.rotation()
      const point = tipHandle === undefined ? zero : world.getCollider(tipHandle).translation()
      const a = rod?.rotation(),
        axis = t.pendulum ? 'x' : 'y'
      return {
        tipX: point.x,
        tipZ: point.z,
        x: p.x,
        y: p.y,
        z: p.z,
        vy: body?.linvel().y ?? 0,
        rotation: r ? [r.x, r.y, r.z, r.w] : [0, 0, 0, 1],
        q: a ? 2 * Math.atan2(a[axis], a.w) : angle,
        w: rod ? rod.angvel()[axis] : omega,
        base: carriage.translation().x,
        momentum: baseKg * carriage.linvel().x + armKg * (rod?.linvel().x ?? 0),
      }
    },
    step(torque, goal, removed) {
      if (removed && body?.isEnabled()) body.setEnabled(false)
      if (driver) {
        const from = { at: driver.translation(), q: target.q }
        omega = (goal - angle) / dt
        angle = goal
        target.at.x = length * Math.sin(angle)
        target.at.z = length * Math.cos(angle)
        advanceSurface({ body: driver, from, to: target }, 1)
      }
      if (rod && !t.pendulum) {
        rod.resetTorques(true)
        rod.addTorque({ x: 0, y: torque, z: 0 }, true)
      }
      world.step(queue)
      let force = 0
      queue.drainContactForceEvents((e) => {
        if (e.collider1() === tipHandle) force += e.totalForce().x
        if (e.collider2() === tipHandle) force -= e.totalForce().x
      })
      return force
    },
    save: () => [angle, omega, ...world.takeSnapshot()],
    free() {
      queue.free()
      world.free()
    },
  }
}
