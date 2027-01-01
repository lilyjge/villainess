import { mj } from '../src/physical/mj.ts'
import { sub, xyz } from '../src/physical/schema.ts'

const geom = mj.mjtObj.mjOBJ_GEOM.value
// Force-weighted horizontal speed at the actual contact points. Pure
// rolling has zero tangential speed, even when the ankle is moving.
export function soles(w, buffer, actor = 0) {
  const weight = [0, 0],
    sum = [0, 0]
  for (const c of w.contacts) {
    const g = c.a === 0 ? c.b : c.b === 0 ? c.a : -1
    if (g < 0) continue
    const m = w.names[w.model.geom_bodyid[g]].match(/^p(\d+)_(Foot|Toe)_([LR])$/)
    if (!m || Number(m[1]) !== actor) continue
    const j = Number(m[3] === 'R')
    mj.mj_objectVelocity(w.model, w.data, geom, g, buffer, 0)
    const [wx, wy, wz, x, , z] = buffer.GetView()
    const [dx, dy, dz] = sub(c.point, xyz(w.data.geom_xpos, g))
    sum[j] += c.force * Math.hypot(x + wy * dz - wz * dy, z + wx * dy - wy * dx)
    weight[j] += c.force
  }
  return { weight, slip: weight.map((f, j) => (f > 10 ? sum[j] / f : 0)) }
}
