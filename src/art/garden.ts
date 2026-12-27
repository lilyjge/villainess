import {
  BufferGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  TorusGeometry,
  Vector3,
} from 'three'
import { Batch, random, shade, solid } from './paint.ts'
import { attach, branch, shoot as shootWithStem, blossom, pinkSilk } from './growth.ts'
import { hall } from '../core/plan.ts'
import { limestone } from './masonry.ts'
import { tau } from '../core/gait.ts'

function blade(petal: boolean) {
  const g = new BufferGeometry()
  const w = petal ? 0.54 : 0.35
  const p = [
    0,
    0,
    0,
    -w * 0.76,
    0.29,
    0.06,
    w * 0.76,
    0.29,
    0.06,
    -w,
    0.66,
    0.11,
    w,
    0.66,
    0.11,
    -w * 0.64,
    0.92,
    0.28,
    w * 0.64,
    0.92,
    0.28,
    0,
    petal ? 0.94 : 1.38,
    0.2,
  ]
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setIndex([0, 2, 1, 1, 2, 3, 3, 2, 4, 3, 4, 5, 5, 4, 6, 5, 6, 7])
  g.computeVertexNormals()
  return g
}
// One reusable shoot with seven leaves. A few tilted instances give shrubs
// an irregular silhouette at a fraction of the cost of individual leaf meshes.
function shoot() {
  const g = new BufferGeometry()
  const p = [],
    colors = [],
    triangles = []
  for (let i = 0; i < 7; i++) {
    const s = i % 2 ? 1 : -1
    const angle = i * 2.78,
      cos = Math.cos(angle),
      sin = Math.sin(angle)
    const y = i * 0.127,
      span = 0.82 - 0.048 * i
    const r = i === 6 ? 0.16 : span
    const base = p.length / 3
    for (const [a, b, d] of [
      [0, 0, 0],
      [0.47, 0.29, 0.23],
      [1, i === 6 ? 0.75 : 0.47, 0],
      [0.54, 0.31, -0.245],
    ]) {
      p.push(a * r * cos - d * sin, b + y + s * d * 0.41, a * r * sin + d * cos)
      const f = 0.59 + 0.27 * a + 0.04 * i
      colors.push(f, f, 0.89 * f)
    }
    triangles.push(base, base + 1, base + 3, base + 3, base + 1, base + 2)
  }
  g.setAttribute('position', new Float32BufferAttribute(p, 3))
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.setIndex(triangles)
  g.computeVertexNormals()
  return g
}
const bud = blade(true),
  leaf = shoot(),
  bough = new CylinderGeometry(0.64, 1, 1, 7)
const leaves = new MeshStandardMaterial({ side: DoubleSide, roughness: 0.86, vertexColors: true })
const blush = new MeshStandardMaterial({
  side: DoubleSide,
  roughness: 0.78,
  emissive: 0x41111c,
  emissiveIntensity: 0.23,
})
const sky = new Vector3(0, 1, 0)
const mineral = new MeshStandardMaterial({ roughness: 0.95, vertexColors: true })
function stone<T extends BufferGeometry>(g: T) {
  const p = g.getAttribute('position'),
    colors = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const k =
      1 +
      0.12 * Math.sin(8 * x + 3 * y) +
      0.078 * Math.cos(11 * y - 7 * z) +
      0.1 * Math.sin(7 * z + 4 * x)
    p.setXYZ(i, x * k + 0.09 * y, k * y * 0.9 + y * 0.1, k * z)
    const c = 0.67 + 0.21 * y + 0.6 * (k - 1)
    colors.push(c * 0.94, c * 0.97, c)
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}
const gem = stone(new IcosahedronGeometry(1, 2))
const eyelet = stone(new TorusGeometry(0.73, 0.33, 7, 13))
const plainStone = { gem, eyelet, mineral }
function crag(b: Batch, x: number, z: number, k: number, detailed: boolean) {
  const { gem, eyelet, mineral } = detailed ? limestone() : plainStone
  b.add(gem, mineral, 0x939195, x, 0.11 * k, z, 0.47 * k, 0.46 * k, 0.41 * k, 0.8, 0.32, 0.3)
  b.add(
    gem,
    mineral,
    0x888382,
    x + 0.11 * k,
    0.49 * k,
    z - 0.03 * k,
    0.32 * k,
    0.55 * k,
    0.28 * k,
    1,
    0.38,
  )
  b.add(
    eyelet,
    mineral,
    0xb5aaa2,
    x - 0.16 * k,
    0.878 * k,
    z,
    0.32 * k,
    0.53 * k,
    0.83 * k,
    -0.66,
    0.43,
  )
  b.add(
    gem,
    mineral,
    0xa9a3a1,
    x - 0.26 * k,
    0.61 * k,
    z + 0.003 * k,
    0.268 * k,
    0.24 * k,
    0.25 * k,
    1.5,
    -0.51,
  )
  b.add(gem, mineral, 0x938b86, x - 0.41 * k, 0.31 * k, z, 0.24 * k, 0.36 * k, 0.32 * k, 1.56, 0.26)
  b.shadow(x, z, k * 1.85, k * 1.38, 0.42)
}
// Bend growth near the eaves back into the same court. Keep whole
// sprays on their own side of the wall, including their tips.
function insideCourt(p: Vector3, parent: Vector3, radius: number) {
  const { left, right, near, far } = hall.bounds
  const sign = Math.sign(parent.z - hall.arch.z)
  const margin = sign * (p.z - hall.arch.z)
  p.z += sign * Math.max(0, 0.17 + radius - margin)
  p.x = Math.min(right - radius, Math.max(left + radius, p.x))
  p.z = Math.min(near - radius, Math.max(far + radius, p.z))
  p.y = Math.max(p.y, 0.012)
  return p
}

export function garden(split = false) {
  const rand = random(88181),
    detail = random(3211)
  const patch = split ? shade(1, 1, 0.32) : null
  let ground = new Batch('Shade at the roots')
  let trees = new Batch('Plum boughs and scholar stones')
  let canopy = new Batch('Spring in the court')
  function finish() {
    const g = new Group()
    g.add(trees.finish(), canopy.finish(true, true))
    if (patch) {
      const below = ground.finish(false, false)
      if (below.children.length) g.add(below)
      ground = new Batch('Shade at the roots')
    }
    trees = new Batch('Courtyard planting')
    canopy = new Batch('New leaves')
    return g
  }
  const pick = (a: number[]) => a[Math.floor(rand() * a.length)]
  function tuft(center: Vector3, pink: boolean, span: number, num: number, shade = false) {
    const rose = [0xf592a5, 0xffb8b4, 0xffe1cf, 0xffcbcb, 0xf18c99]
    const chartreuse = [0xb6b846, 0xe0b23c, 0xefaa35, 0xf7c657, 0xffd674, 0xbacf55]
    const jade = [0x597743, 0x8d9f46, 0x8c9b4a, 0xb4b649, 0x576c3f, 0x8eaa58]
    for (let i = 0; i < num; i++) {
      const off = new Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5)
        .normalize()
        .multiplyScalar(span * (0.22 + rand() * 0.32))
      off.y *= 0.73
      const pos = center.clone().add(off)
      const size = pink ? 0.028 + rand() * 0.046 : 0.128 + rand() * 0.119
      const rot = new Quaternion().setFromEuler(new Euler(rand() * tau, rand() * tau, rand() * tau))
      const tint = pick(pink ? rose : shade && off.y < 0.13 ? jade : chartreuse)
      if (split) {
        insideCourt(pos, center, size * (pink ? 1.07 : 1.49))
        attach(
          canopy,
          center,
          pos,
          pink ? 0x774036 : shade ? 0x627132 : 0x94713a,
          pink ? 0.0044 : 0.0055,
        )
        if (pink) {
          const r = size * 0.91
          canopy.add(blossom, pinkSilk, tint, pos.x, pos.y, pos.z, r, r, r, rot)
          continue
        }
      }
      if (pink) {
        for (let j = 0; j < 5; j++) {
          const q = new Quaternion()
            .setFromAxisAngle(new Vector3(0, 0, 1), (j * tau) / 5)
            .premultiply(rot)
          canopy.add(bud, blush, tint, pos.x, pos.y, pos.z, size, size, size, q)
        }
      } else {
        const q = new Quaternion().setFromUnitVectors(
          sky,
          off
            .clone()
            .add(new Vector3(0, 0.17, 0))
            .normalize(),
        )
        const l = split ? size * (0.84 + 0.25 * detail()) : size
        canopy.add(split ? shootWithStem : leaf, leaves, tint, pos.x, pos.y, pos.z, l, l, l, q)
        if (split && shade && off.y < 0.16) {
          const widen = 0.6 + detail() * 0.33
          const lower = center
            .clone()
            .add(new Vector3(off.x * widen, -center.y * (0.65 + detail() * 0.24), off.z * widen))
          insideCourt(lower, center, l * 1.2)
          const direction = lower.clone().sub(center).setY(0.038).normalize()
          attach(canopy, center, lower, 0x3e491d, 0.006)
          const s = l * 0.91
          canopy.add(
            shootWithStem,
            leaves,
            jade[Math.floor(detail() * jade.length)],
            lower.x,
            lower.y,
            lower.z,
            s,
            s,
            s,
            new Quaternion().setFromUnitVectors(sky, direction),
          )
        }
      }
    }
  }
  const trunks: { foot: Vector3; at: (y: number) => Vector3 }[] = []
  function limb(
    from: Vector3,
    to: Vector3,
    r: number,
    depth: number,
    pink: boolean,
    joint?: Vector3,
  ) {
    const delta = to.clone().sub(from),
      m = from.clone().lerp(to, 0.5),
      len = delta.length()
    const axis = new Quaternion().setFromUnitVectors(sky, delta.clone().normalize())
    const wood = pick([0x6e4132, 0x70493e, 0x542f28, 0x764d3b])
    let end = to,
      middle = m
    if (split) {
      // Attach the three lower boughs to the curved trunk nearest the
      // original join. Their tip locations and random stream stay fixed.
      if (!joint && depth < 3) {
        const nearest = trunks.reduce((a, b) =>
          a.foot.distanceToSquared(from) < b.foot.distanceToSquared(from) ? a : b,
        )
        joint = nearest.at(from.y)
      }
      end = insideCourt(to.clone(), joint ?? from, r * 2)
      const at = branch(trees, joint ?? from, end, r, depth, wood)
      middle = at(0)
      if (depth === 3) trunks.push({ foot: from, at: (y) => at(((y - m.y) / delta.y) * len) })
    } else trees.add(bough, solid, wood, m.x, m.y, m.z, r, len + r * 0.82, r, axis)
    if (depth > 0) {
      const n = depth === 3 ? 4 : 3
      for (let i = 0; i < n; i++) {
        const a = (i * tau) / n + rand() * 1.91
        const step = new Vector3(Math.cos(a), 0.1 + rand() * 0.84, Math.sin(a))
        if (depth === 1) step.y -= 0.31
        step.addScaledVector(delta, 0.38)
        step.setLength(len * (0.55 + rand() * 0.31))
        limb(to, to.clone().add(step), r * (0.48 + rand() * 0.26), depth - 1, pink, end)
      }
    } else {
      tuft(end, pink, pink ? 0.72 : 1.04, pink ? 18 : 16)
      if (pink) tuft(middle, true, 0.48, 7)
    }
  }
  function tree(x: number, z: number, h: number, pink = false) {
    limb(new Vector3(x, -0.08, z), new Vector3(x - 0.28, h * 0.65, z + 0.16), h * 0.065, 3, pink)
    trees.shadow(x, z, 3.15, 2.6, 0.37)
  }
  function bush(x: number, z: number, w: number, h: number) {
    const p = new Vector3(x, h, z)
    const spread = w * (split ? 0.21 : 0.4)
    trees.add(
      gem,
      mineral,
      0x526233,
      x,
      h * (split ? 0.6 : 0.55),
      z,
      spread,
      h * (split ? 0.4 : 0.73),
      spread,
      rand() * tau,
    )
    if (patch)
      ground.add(patch.geometry, patch.material, 0xffffff, x, 0.004, z, 1.7 * w, 1, 1.7 * w)
    tuft(p, false, w, 43, true)
  }
  tree(4.45, 0.32, 2.73, true)
  tree(4.79, -4.76, 2.45, true)
  tree(5.38, 5.18, 2.48)
  limb(new Vector3(4.42, 1.2, -4.48), new Vector3(3.92, 1.94, -4.26), 0.082, 2, true)
  crag(trees, 3.94, -1.47, 1.36, split)
  crag(trees, 4.27, 2.24, 0.72, split)
  for (let i = 0; i < 33; i++)
    bush(3.39 + rand() * 2.19, rand() * 11 - 5, 0.72 + rand() * 0.44, 0.21 + rand() * 0.58)
  const side = finish()
  // Keep the private scene batched exactly as it was. Only a spectator
  // needs to cut away individual foreground trees or stones.
  const foreground: { x: number; z: number; group: Group; stone?: number }[] = []
  const separate = (x: number, z: number, stone?: number) => {
    if (split) foreground.push({ x, z, group: finish(), stone })
  }
  const groveTrees: [number, number, number, boolean?][] = [
    [-4.8, -7.2, 2.21, true],
    [-1.3, -13.17, 2.4],
    [5.21, -13.09, 2.18],
    [-0.97, -10.05, 2.04],
  ]
  for (const [x, z, h, pink] of groveTrees) {
    tree(x, z, h, pink)
    separate(x - 0.28, z + 0.16)
  }
  limb(new Vector3(-1.16, 1.12, -9.98), new Vector3(-0.45, 1.64, -9.83), 0.081, 2, false)
  separate(-0.88, -9.86)
  limb(new Vector3(4.9, 1.3, -13), new Vector3(4.05, 1.56, -12.98), 0.079, 2, false)
  separate(4.42, -12.94)
  for (const [x, z, size] of [
    [-4.34, -6, 1.03],
    [5, -8.2, 1.28],
    [-1.52, -10.07, 0.91],
    [3.94, -10.02, 0.87],
    [-0.17, -13.01, 0.96],
    [4.68, -12.93, 0.74],
  ]) {
    crag(trees, x, z, size, split)
    separate(x, z, size)
  }
  for (let i = 0; i < 5; i++) {
    bush(-1.95 + i * 0.4, -10.15 + rand() * 0.14, 0.6, 0.19 + rand() * 0.32)
    bush(-1.95 + i * 0.49, -12.64 - rand() * 0.31, 0.67, 0.26 + rand() * 0.42)
    bush(3.47 + i * 0.29, -10.13 + rand() * 0.22, 0.64, 0.25 + rand() * 0.34)
    bush(4.39 + i * 0.28, -12.65 - rand() * 0.31, 0.81, 0.27 + rand() * 0.39)
  }
  for (const z of [-7.7, -9, -10.21, -5.7]) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const x = side * (4.85 + rand())
        bush(x, z + rand() * 0.6, 1.12, 0.29 + rand() * 0.41)
      }
    }
  }
  const grove = finish()
  for (const t of foreground) grove.add(t.group)
  // Petals that have settled on the paving have a curled, two-sided profile.
  for (let i = 0; i < 175; i++) {
    const x = rand() * 5.24 - 2.6,
      z = rand() * 14 - 8.8,
      s = 0.018 + rand() * 0.033
    canopy.add(
      bud,
      blush,
      pick([0xffc9c5, 0xc76265, 0xffaca3]),
      x,
      0.004,
      z,
      s,
      s,
      s,
      rand() * tau,
      0.04,
      -1.57,
    )
  }
  return { side, grove, foreground, path: canopy.finish(false) }
}

export class Petals {
  mesh = new InstancedMesh(bud, blush, 36)
  private dummy = new Object3D()
  private particles: { x: number; z: number; r: number; angle: number; fall: number }[]
  constructor() {
    const rand = random(164)
    this.mesh.name = 'Windblown petals'
    this.mesh.frustumCulled = false
    this.particles = Array.from({ length: this.mesh.count }, () => ({
      x: rand() * 6 - 2.5,
      z: rand() * 10.8 - 8.2,
      r: 0.022 + rand() * 0.036,
      angle: rand() * tau,
      fall: 0.19 + rand() * 0.26,
    }))
    this.tick(0)
  }
  tick(t: number) {
    this.particles.forEach((p, i) => {
      const a = p.angle,
        phase = (t * p.fall + a * 5) % 3.85
      this.dummy.position.set(
        p.x - 0.29 * phase + 0.29 * Math.sin(t * 1.26 + a),
        3.84 - phase,
        p.z + 0.26 * Math.cos(t * 0.9 + a),
      )
      this.dummy.rotation.set(a + t * 0.92, Math.sin(t + a) * 2, t * 1.89 + a)
      this.dummy.scale.setScalar(p.r * Math.min(1, (3.85 - phase) * 6, phase * 6))
      this.dummy.updateMatrix()
      this.mesh.setMatrixAt(i, this.dummy.matrix)
    })
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
