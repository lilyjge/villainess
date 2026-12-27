import load from '@mujoco/mujoco'
import {
  armKg,
  baseKg,
  g,
  kick,
  length,
  pad,
  room,
  setup,
  size,
  thickness,
  limit,
  type Solver,
  type Trial,
} from './fixture.ts'
const binary =
  typeof document === 'undefined' ? null : document.getElementById('mujoco-wasm')?.textContent
const mj = await load(
  binary ? { wasmBinary: Uint8Array.from(atob(binary), (c) => c.charCodeAt(0)) } : {},
)
export const mujocoVersion = mj.mj_versionString()
const spec = mj.mjtState.mjSTATE_INTEGRATION.value
const half = (a: readonly number[]) => a.map((x) => x / 2).join(' ')

export function modelXml(t: Trial, dt: number) {
  const { x, y, z, kg, mu, pivot } = setup(t)
  const arm = !t.drop
  const segment = t.pendulum ? [0, -length / 2, 0] : [0, 0, length / 2]
  const dims = t.pendulum ? [thickness, length, thickness] : [thickness, thickness, length]
  return `<mujoco>
 <option timestep="${dt}" gravity="0 -${g} 0" cone="elliptic" integrator="Euler"/>
 <default><geom type="box" friction="${mu}" solref="${t.elastic ? '.012 .24' : '.004 1'}" solimp=".95 .99 .001"/></default>
 <worldbody>
 ${room.map((b) => `<geom pos="${b.at.join(' ')}" size="${half(b.size)}"/>`).join('\n')}
 ${
   t.pendulum
     ? ''
     : `<body pos="${x} ${y} ${z}">${t.stop ? '' : '<freejoint/>'}
 <geom name="load" size="${half(size)}" mass="${kg}"/></body>`
 }
 ${
   arm
     ? `<body pos="0 ${pivot} 0">
 ${t.mobile ? `<joint type="slide" axis="1 0 0"/><inertial pos="0 0 0" mass="${baseKg}" diaginertia=".01 .01 .01"/>` : ''}
 <body><joint name="hinge" axis="${t.pendulum ? '1 0 0' : '0 1 0'}"/>
 <geom pos="${segment.join(' ')}" size="${half(dims)}" mass="${armKg}" contype="0" conaffinity="0"/>
 ${t.pendulum ? '' : `<geom name="pad" type="sphere" pos="0 0 ${length}" size="${pad}" mass="0" priority="1" condim="1"/>`}
 </body></body>`
     : ''
 }
 </worldbody>
 ${arm && !t.pendulum ? `<actuator><motor joint="hinge" ctrllimited="true" ctrlrange="-${limit} ${limit}"/></actuator>` : ''}
 </mujoco>`
}
export function mujoco(t: Trial, dt: number, state?: number[]): Solver {
  const model = mj.MjModel.from_xml_string(modelXml(t, dt))
  const data = new mj.MjData(model),
    buffer = new mj.DoubleBuffer(6)
  const stationary = setup(t)
  const free = !t.stop && !t.pendulum
  const motor = !t.drop && !t.pendulum
  const tip = model.ngeom - 1
  if (t.pendulum) data.qvel[0] = kick
  if (state) mj.mj_setState(model, data, state, spec)
  return {
    read() {
      const p = data.qpos,
        v = data.qvel
      const q = t.drop ? 0 : p.at(-1),
        w = t.drop ? 0 : v.at(-1)
      const speed = t.mobile ? v.at(-2) : 0
      return {
        tipX: motor ? (t.mobile ? p.at(-2) : 0) + length * Math.sin(q) : 0,
        tipZ: motor ? length * Math.cos(q) : 0,
        x: free ? p[0] : stationary.x,
        y: free ? p[1] : stationary.y,
        z: free ? p[2] : stationary.z,
        vy: free ? v[1] : 0,
        rotation: free ? [p[4], p[5], p[6], p[3]] : [0, 0, 0, 1],
        q,
        w,
        base: t.mobile ? p.at(-2) : 0,
        momentum: (armKg + baseKg) * speed + (motor ? ((armKg * length) / 2) * Math.cos(q) * w : 0),
      }
    },
    step(torque, _goal, removed) {
      if (removed) model.geom_contype[room.length] = model.geom_conaffinity[room.length] = 0
      if (motor) data.ctrl[0] = torque
      mj.mj_step(model, data)
      if (!motor || !data.ncon) return 0
      let force = 0
      const list = data.contact
      for (let i = 0; i < data.ncon; i++) {
        const c = list.get(i)!
        if (c.geom1 === tip || c.geom2 === tip) {
          mj.mj_contactForce(model, data, i, buffer)
          force += buffer.GetView()[0] * c.frame[0] * (c.geom1 === tip ? 1 : -1)
        }
        c.delete()
      }
      list.delete()
      return force
    },
    save() {
      const saved = new mj.DoubleBuffer(mj.mj_stateSize(model, spec))
      mj.mj_getState(model, data, saved, spec)
      const values = Array.from<number>(saved.GetView())
      saved.delete()
      return values
    },
    free() {
      buffer.delete()
      data.delete()
      model.delete()
    },
  }
}
