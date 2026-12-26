// Shared surfaces for the existing observer garden. The anchor points,
// branching pattern and picking coordinates stay with the planting plan.
import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  MeshStandardMaterial,
  Quaternion,
  RepeatWrapping,
  Vector3,
} from 'three'
import { tau } from '../core/gait.ts'
import { type Batch, random, textureCanvas } from './paint.ts'

function bark() {
  const r = random(430)
  const map = textureCanvas(384, 768, (c) => {
    c.fillStyle = '#d4d1cd'
    c.fillRect(0, 0, 384, 768)
    c.lineCap = 'round'
    for (let i = 0; i < 3300; i++) {
      const broad = i < 390
      const x = r() * 384,
        y = r() * 904 - 136
      const w = (broad ? 13 : 2.1) * r() + 0.52,
        h = (broad ? 218 : 80) * r() + 4
      const side = r() > 0.5 ? 1 : -1
      const k = r() * 6
      const stroke = new Path2D()
      for (let j = 0; j < 8; j++) {
        const v = y + (h * j) / 7
        const u =
          x +
          5 * Math.sin(v * 0.036 + 0.83 * Math.cos((x * tau) / 384)) +
          side * Math.sin(j * 0.85 + k) * 2.5 +
          r() * 3.82
        stroke.lineTo(u, v)
      }
      for (const dx of [0, x < 192 ? 384 : -384]) {
        c.save()
        c.translate(dx, 0)
        c.lineWidth = w
        c.strokeStyle = broad ? '#493a3533' : '#452a2446'
        c.stroke(stroke)
        c.translate(w * 0.55, -1)
        c.lineWidth = w * 0.34
        c.strokeStyle = broad ? '#fff3e555' : '#fff7e579'
        c.stroke(stroke)
        c.restore()
      }
    }
    for (let i = 0; i < 9700; i++) {
      c.fillStyle = r() > 0.5 ? '#faf3dd79' : '#240e165b'
      c.fillRect(r() * 384, r() * 768, r() * 2.6 + 0.35, r() * 4 + 0.85)
    }
  })
  map.wrapS = RepeatWrapping
  return new MeshStandardMaterial({ map, bumpMap: map, bumpScale: 0.0036, roughness: 0.96 })
}

// The sweep returns to the same axis at both joints. Each ring has
// longitudinal ribs, gentler at the tip and much broader at a tree root.
function sweepAt(h: number) {
  const sweep = Math.sin(Math.PI * h)
  const dx = sweep * (0.6 + 0.69 * Math.sin(tau * h + 0.48) + Math.sin(h * 17) * 0.104)
  const dz = sweep * (0.47 * Math.sin(tau * h + 2.12) - 0.17)
  return new Vector3(dx, 0, dz)
}
function bend(sides: number, rings: number, main = false) {
  const g = new CylinderGeometry(0.62, 1, 1, sides, rings)
  const p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const h = y + 0.5
    const a = Math.atan2(z, x) + h * 0.9 + 0.34 * Math.sin(7.3 * h)
    const lobes = Math.sin(5 * a) + 0.48 * Math.cos(3 * a + 7 * h) + 0.36 * Math.sin(8 * a - 2 * h)
    const k = 1 + lobes * 0.063 + (main ? Math.max(0, 1 - h * 4.3) ** 2 * (0.52 + 0.3 * lobes) : 0)
    const { x: dx, z: dz } = sweepAt(h)
    p.setXYZ(i, x * k + dx, y, z * k + dz)
  }
  g.computeVertexNormals()
  const n = g.getAttribute('normal')
  for (let i = 0; i <= rings; i++) {
    const j = i * (sides + 1)
    const v = new Vector3()
      .fromBufferAttribute(n, j)
      .add(new Vector3().fromBufferAttribute(n, j + sides))
      .normalize()
    n.setXYZ(j, v.x, v.y, v.z)
    n.setXYZ(j + sides, v.x, v.y, v.z)
  }
  return g
}

const trunk = bend(19, 17, true),
  limb = bend(10, 8),
  tip = bend(7, 4)
let skin: MeshStandardMaterial | undefined
const vertical = new Vector3(0, 1, 0)
export function branch(
  b: Batch,
  start: Vector3,
  end: Vector3,
  r: number,
  depth: number,
  color: number,
) {
  const delta = end.clone().sub(start),
    length = delta.length() + r * 0.82
  const middle = start.clone().lerp(end, 0.5)
  const phase = middle.x * 3.14 + middle.z * 2.1 + length * 13
  const axis = new Quaternion().setFromUnitVectors(vertical, delta.normalize())
  const section = depth === 3 ? trunk : depth > 0 ? limb : tip
  const angle = new Quaternion().setFromAxisAngle(vertical, phase).premultiply(axis)
  b.add(section, (skin ??= bark()), color, middle.x, middle.y, middle.z, r, length, r, angle)
  return (distance: number) =>
    middle
      .clone()
      .addScaledVector(delta, distance)
      .add(
        sweepAt(0.5 + distance / length)
          .multiplyScalar(r)
          .applyQuaternion(angle),
      )
}

class Spray {
  xyz: number[] = []
  rgb: number[] = []
  index: number[] = []
  point(x: number, y: number, z: number, l: number) {
    this.xyz.push(x, y, z)
    this.rgb.push(l, l * 0.99, l * 0.96)
  }
  finish() {
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(this.xyz, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.rgb, 3))
    g.setIndex(this.index)
    g.computeVertexNormals()
    return g
  }
}

// Fold the leaf along a lit midrib. One stem supports the entire shoot.
function spray() {
  const s = new Spray()
  for (const d of [-1, 1]) {
    s.point(0.024 * d, 0, 0, 0.28)
    s.point(0.006 * d, 0.79, 0, 0.53)
  }
  s.index.push(0, 1, 2, 1, 2, 3)
  for (let i = 0; i < 7; i++) {
    const turn = i * 2.74
    const a = Math.cos(turn),
      b = Math.sin(turn)
    const width = 0.17 - i * 0.003
    const length = i === 6 ? 0.174 : 0.757 - i * 0.046
    const center = 0.121 * i,
      dy = i === 6 ? 0.546 : 0.31 + 0.033 * i
    const base = s.xyz.length / 3
    for (const [along, across, lift, shade] of [
      [0, 0, 0, 0.43],
      [0.36, -0.87, 0.072, 0.73],
      [0.71, -0.85, 0.044, 0.86],
      [1, 0, -0.028, 1.07],
      [0.71, 0.93, 0.12, 0.83],
      [0.34, 0.81, 0.088, 0.69],
    ]) {
      const d = width * across,
        u = length * along
      s.point(
        a * u - b * d,
        center + along * dy + lift + d * (i % 2 ? 0.42 : -0.38),
        b * u + a * d,
        shade * (0.72 + 0.063 * i),
      )
    }
    for (const j of [0, 3, 1, 1, 3, 2, 0, 5, 3, 5, 4, 3]) s.index.push(base + j)
  }
  return s.finish()
}

function plum() {
  const s = new Spray()
  for (let i = 0; i < 5; i++) {
    const angle = (i * tau) / 5,
      a = Math.cos(angle),
      b = Math.sin(angle)
    const base = s.xyz.length / 3
    for (const [l, d, h, t] of [
      [0, 0, 0, 0.31],
      [0.43, -0.36, 0.11, 0.66],
      [0.77, -0.48, 0.16, 0.97],
      [1, -0.28, 0.31, 1.18],
      [1, 0.24, 0.26, 1.17],
      [0.73, 0.49, 0.27, 1.07],
      [0.38, 0.33, 0.14, 0.79],
      [0.5, 0, 0.07, 0.93],
    ])
      s.point(a * l - b * d, b * l + a * d, h + (i % 2) * l * 0.083, t)
    for (let j = 0; j < 7; j++) s.index.push(base + 7, base + j, base + ((j + 1) % 7))
  }
  // A single raised centre catches oblique light on either face.
  for (const side of [-1, 1]) {
    const base = s.xyz.length / 3
    s.point(0, 0, side * 0.27, 1.79)
    for (let i = 0; i < 5; i++)
      s.point(0.18 * Math.cos((i * tau) / 5), 0.18 * Math.sin((i * tau) / 5), side * 0.044, 1.25)
    for (let j = 0; j < 5; j++) s.index.push(base, base + j + 1, base + ((j + 1) % 5) + 1)
  }
  return s.finish()
}
export const shoot = spray(),
  blossom = plum()
export const pinkSilk = new MeshStandardMaterial({
  side: DoubleSide,
  vertexColors: true,
  roughness: 0.83,
  emissive: 0x501622,
  emissiveIntensity: 0.24,
})

const stem = new CylinderGeometry(0.42, 1, 1, 3, 1, true)
const twig = new MeshStandardMaterial({ roughness: 1 })
export function attach(b: Batch, from: Vector3, to: Vector3, tint: number, width: number) {
  const d = to.clone().sub(from)
  if (d.lengthSq() < 0.0001) return
  const m = from.clone().lerp(to, 0.5)
  b.add(
    stem,
    twig,
    tint,
    m.x,
    m.y,
    m.z,
    width,
    d.length(),
    width,
    new Quaternion().setFromUnitVectors(vertical, d.normalize()),
  )
}
