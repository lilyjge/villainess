import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Quaternion,
  SRGBColorSpace,
  TextureLoader,
  TubeGeometry,
  Vector3,
} from 'three'
import { hook, clamp } from '../core/plan.ts'
import { Batch, gilt, solid, inks } from './paint.ts'
import sachetSheet from '../../references/props/08-crimson-sachet.png?url'

const silk = new TextureLoader().load(sachetSheet)
silk.colorSpace = SRGBColorSpace
silk.anisotropy = 4

// A gathered, sewn volume. Only the two panels' embroidery and weave come
// from the concept sheet. The pouch has an actual seam, loop and moving tassel.
function pouch() {
  const g = new BufferGeometry(),
    p = [],
    uv = [],
    ids = []
  const rings = [
    [0.093, 0.012, 0.011],
    [0.099, 0.019, 0.013],
    [0.116, 0.033, 0.02],
    [0.148, 0.047, 0.026],
    [0.178, 0.052, 0.027],
    [0.189, 0.049, 0.023],
    [0.194, 0.041, 0.017],
    [0.196, 0.028, 0.009],
    [0.197, 0.001, 0.001],
  ]
  const n = 28
  for (let side = 0; side < 2; side++) {
    const begin = p.length / 3
    for (const [j, [y, w, d]] of rings.entries())
      for (let k = 0; k <= n; k++) {
        const a = (k / n - 0.5 + side) * Math.PI
        const s = Math.sin(a),
          f = 1 + Math.cos(a * 14) * 0.07 * (1 - clamp((y - 0.09) * 16))
        p.push(w * Math.sign(s) * Math.abs(s) ** 0.83 * f, -y, d * Math.cos(a) * f)
        uv.push(
          (side === 0 ? 262 + 2500 * w * s : 680 + 1090 * w * s) / 1536,
          1 - (315 + 2690 * (y - 0.093)) / 1024,
        )
        if (j > 0 && k > 0) {
          const i = begin + j * (n + 1) + k
          ids.push(i - n - 2, i - 1, i, i - n - 2, i, i - n - 1)
        }
      }
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(ids)
  g.computeVertexNormals()
  const m = new Mesh(g, new MeshStandardMaterial({ map: silk, roughness: 0.66, color: 0xfff1e2 }))
  m.receiveShadow = m.castShadow = true
  return m
}
const cordMaterial = new MeshStandardMaterial({ color: 0x97140d, roughness: 0.74 })
const down = new Vector3(0, -1, 0),
  up = new Vector3(0, 1, 0),
  length = 0.155
export class Sachet {
  root = new Group()
  private bob = new Group()
  private tassel = new Group()
  private velocity = new Vector3()
  private center = new Vector3()
  private swing = new Vector3()
  private next = new Vector3()
  private twist = new Quaternion()
  private held = false
  constructor() {
    const b = new Batch('Gathered silk')
    const loop = new CatmullRomCurve3(
      [
        [-0.012, -0.092, 0],
        [-0.021, -0.05, 0.002],
        [-0.013, -0.01, 0],
        [0, 0, 0],
        [0.013, -0.01, 0],
        [0.021, -0.05, 0],
        [0.012, -0.092, 0],
      ].map((v) => new Vector3(...v)),
    )
    this.bob.add(new Mesh(new TubeGeometry(loop, 36, 0.0034, 7, false), cordMaterial))
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6
      b.oval(
        0.017 * Math.sin(a),
        -0.082,
        0.012 * Math.cos(a),
        0.011,
        0.014,
        0.0065,
        i % 2 === 0 ? 0xb82f18 : 0x921609,
        solid,
        Math.sin(a) * 0.52,
        a,
      )
    }
    b.cyl(0, -0.095, 0, 0.019, 0.007, 0x7e1609, solid)
    b.oval(0, -0.206, 0, 0.011, 0.011, 0.011, inks.gold, gilt)
    this.bob.add(b.finish(), pouch())
    const t = new Batch('Tassel')
    t.cyl(0, -0.006, 0, 0.007, 0.013, 0xb56518, gilt)
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9
      t.stem(
        new Vector3(0.004 * Math.sin(a), -0.01, 0.004 * Math.cos(a)),
        new Vector3(0.016 * Math.sin(a), -0.089 + Math.sin(a * 4.5) * 0.003, 0.016 * Math.cos(a)),
        0.0029,
        new Color(i % 3 === 1 ? 0xec9f1f : 0xe1ac52),
        gilt,
      )
    }
    this.tassel.add(t.finish(false))
    this.tassel.position.y = -0.212
    this.bob.add(this.tassel)
    this.root.add(this.bob)
    this.root.name = 'The crimson sachet'
    this.reset()
  }

  reset() {
    this.held = false
    this.root.position.set(hook.x, hook.y, hook.z)
    this.center.copy(this.root.position).addScaledVector(down, length)
    this.velocity.set(0, 0, 0)
    this.bob.quaternion.identity()
    this.tassel.quaternion.identity()
  }
  move(point: Vector3 | null, dir: number, dt: number) {
    if (!point) {
      if (this.held) this.reset()
      return
    }
    this.root.position.copy(point)
    this.held = true
    if (dt <= 0) return
    // Integrate the mass in world space, then project back to the cord's
    // length. The hand can move in any direction without stretching the loop.
    const { next, swing, center, velocity } = this
    next.copy(center).addScaledVector(velocity, dt)
    next.y -= 9.81 * dt * dt
    swing.subVectors(next, point)
    swing.y = Math.min(-0.08, swing.y)
    swing.normalize()
    if (swing.y > -0.78) {
      swing.y = 0
      swing.setLength(Math.sqrt(1 - 0.78 * 0.78))
      swing.y = -0.78
    }
    next.copy(point).addScaledVector(swing, length)
    velocity.subVectors(next, center).multiplyScalar(Math.exp(-3.8 * dt) / dt)
    center.copy(next)
    this.bob.quaternion.setFromUnitVectors(down, swing)
    this.bob.quaternion.multiply(this.twist.setFromAxisAngle(up, 0.36 * Math.sin(dir)))
    this.tassel.rotation.z = clamp(swing.x * 0.46 - velocity.x * 0.16, -0.44, 0.44)
    this.tassel.rotation.x = clamp(-swing.z * 0.46 + velocity.z * 0.16, -0.44, 0.44)
  }
}
