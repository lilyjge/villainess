import {
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Mesh,
  MeshStandardMaterial,
  Vector3,
} from 'three'
import { hall } from '../core/plan.ts'
import { Batch, gilt, inks, solid } from './paint.ts'
import { doorWall } from './gallery.ts'
import { depth as hallDepth } from '../content/pavilion.ts'

// Four sweeping hips. At each height a smaller rectangle joins the long ridge.
// The same surface supplies tile runs and the raised ribs at the corners.
const slate = new MeshStandardMaterial({
  color: 0x525264,
  roughness: 0.58,
  side: DoubleSide,
})
function tiledRoof(length: number, depth: number, rise: number, detailed = true) {
  const b = new Batch('Glazed tile runs')
  const positions: number[] = [],
    indices: number[] = []
  const a = length / 2,
    d = depth / 2,
    ridge = a - d * 0.76
  const at = (x: number, z: number, t: number) => {
    const edge = Math.min(Math.abs(x) / a, Math.abs(z) / d)
    return new Vector3(
      x * (1 - t + (t * ridge) / a),
      rise * (0.47 * t + 0.53 * t * t) + 0.46 * edge ** 5 * (1 - t) ** 2,
      z * (1 - t),
    )
  }
  const strips = 9
  for (const sign of [-1, 1]) {
    for (const long of [true, false]) {
      const width = long ? length : depth
      const cols = Math.ceil(width / (detailed ? 0.168 : 0.34))
      const surface = (u: number, t: number) =>
        long ? at(a * u, sign * d, t) : at(sign * a, d * u, t)
      for (let i = 0; i <= cols; i++) {
        const u = (2 * i) / cols - 1
        const foot = surface(u, 0)
        if (i) {
          const prev = surface((2 * (i - 1)) / cols - 1, 0)
          b.stem(prev, foot, 0.104, 0x333441, solid)
          b.stem(
            prev.clone().setY(prev.y - 0.125),
            foot.clone().setY(foot.y - 0.125),
            0.063,
            inks.red,
          )
        }
        for (let j = 0; j <= strips; j++) {
          const p = surface(u, j / strips)
          const n = positions.length / 3
          positions.push(...p.toArray())
          if (j && i) {
            const k = n - strips - 1
            indices.push(k - 1, k, n, k - 1, n, n - 1)
          }
          if (!j || (!long && (i === 0 || i === cols))) continue
          const hip = i === 0 || i === cols
          const h = hip ? 0.115 : 0.018
          const before = surface(u, (j - 1) / strips)
          if (hip || detailed || j % 3 === 0) {
            if (!hip && !detailed) before.copy(surface(u, (j - 3) / strips))
            b.stem(
              before.setY(before.y + h),
              p.setY(p.y + h),
              hip ? 0.105 : long ? 0.045 : 0.035,
              hip ? 0x87818a : i % 2 ? 0x686978 : 0x747281,
              solid,
            )
          }
        }
      }
    }
    const tip = sign * ridge
    b.box(tip, rise + 0.26, 0, 0.2, 0.46, 0.25, 0x696472, solid)
    b.stem(
      new Vector3(tip - sign * 0.25, rise + 0.24, 0),
      new Vector3(tip + sign * 0.18, rise + 0.56, 0),
      0.088,
      0x726d76,
      solid,
    )
    b.oval(tip, rise + 0.48, 0, 0.092, 0.133, 0.09, inks.bronze, gilt)
  }
  b.box(0, rise + 0.081, 0, 2 * ridge, 0.246, 0.25, 0x686374, solid)
  b.box(0, rise + 0.224, 0, 2 * ridge, 0.065, 0.32, 0x999098, solid)
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const skin = new Mesh(g, slate)
  skin.castShadow = skin.receiveShadow = true
  const group = b.finish(false)
  group.add(skin)
  return group
}

const eaves = { side: 1.2, depth: 7.5, offset: 2.57 }
export function roofBox(x: number, z: number, bays: number, yaw: number) {
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw)
  const span = bays * hall.bay + 2 * eaves.side
  return {
    x: x - eaves.offset * dx,
    y: 2.84,
    z: z - eaves.offset * dz,
    width: Math.abs(dx) > 0.5 ? eaves.depth : span,
    height: 3.5,
    depth: Math.abs(dx) > 0.5 ? span : eaves.depth,
  }
}

export function pavilion(bays: number, detailed: boolean, enterable = false) {
  const width = bays * hall.bay
  const house = new Group()
  const b = new Batch('Brackets and lintels')
  if (!enterable) b.box(0, 1.67, -2.6, width, 3.34, hallDepth, inks.red)
  else {
    b.box(0, 3.14, 0, width, 0.46, 0.23, inks.red)
    b.box(0, 2.93, 0, width, 0.052, 0.27, inks.dark)
    b.box(0, 2.95, 0, width, 0.026, 0.29, inks.gold, gilt)
    for (let i = 0; i <= bays * 4; i++)
      b.box((i / 4 - bays / 2) * hall.bay, 3.22, -hallDepth / 2, 0.093, 0.12, hallDepth, inks.red)
    for (let i = 1; i < 5; i++) b.box(0, 3.16, (-i * hallDepth) / 5, width, 0.096, 0.14, inks.post)
  }
  b.box(0, 3.45, -2.6, width + 0.55, 0.39, 5.88, inks.dark)
  b.box(0, 3.61, 0.42, width + 0.74, 0.24, 0.3, 0x275554)
  for (const h of [3.48, 3.73]) b.box(0, h, 0.58, width + 0.74, 0.03, 0.035, inks.gold, gilt)
  for (let i = 0; i <= bays; i++) {
    const x = -width / 2 + i * hall.bay
    if (!enterable) {
      b.cyl(x, 1.66, 0.49, 0.145, 3.32, inks.post)
      b.cyl(x, 0.11, 0.49, 0.222, 0.22, inks.stone, solid)
      b.cyl(x, 3.02, 0.49, 0.166, 0.085, inks.bronze, gilt)
    }
    for (let j = 0; j < 3; j++) {
      b.box(
        x,
        3.14 + 0.122 * j,
        0.49,
        0.45 + j * 0.28,
        0.118,
        0.38 + j * 0.137,
        j === 1 ? 0x386867 : inks.post,
      )
      for (const s of [-1, 1])
        b.box(
          x + s * (0.168 + 0.14 * j),
          3.2 + 0.122 * j,
          0.5,
          0.14,
          0.15,
          0.4 + j * 0.137,
          inks.bronze,
          gilt,
        )
    }
  }
  const cover = tiledRoof(width + 2 * eaves.side, eaves.depth, 2.09, detailed)
  cover.position.set(0, 3.85, -eaves.offset)
  house.add(b.finish(), cover)
  if (!enterable) house.add(doorWall(width, bays, detailed))
  return house
}
export function westChambers(recessed = false) {
  const jambs = []
  const lining = new Batch('West chambers')
  for (const z of [-2.05, 3.45]) {
    lining.box(-4.52, 3.49, z, 3.8, 0.17, 5.5, inks.dark)
    for (let i = -4; i <= 4; i++)
      lining.box(-4.52, 3.36, z + i * 0.606, 3.8, 0.106, 0.089, inks.red)
    for (const s of [-1, 1]) {
      // The moving doors run on the gallery side. Keep the frame
      // behind the track and clear of the pull at both end stops.
      const x = recessed ? -2.698 : -2.65,
        at = z + s * (recessed ? 1.014 : 0.85),
        w = recessed ? 0.102 : 0.235,
        d = 0.1
      jambs.push({
        left: x - w / 2 - 0.12,
        right: x + w / 2 + 0.12,
        near: at + d / 2 + 0.12,
        far: at - d / 2 - 0.12,
      })
      lining.box(x, 1.69, at, w, 3.38, d, inks.post)
      lining.box(x, 2.68, at, recessed ? 0.109 : 0.25, 0.047, 0.128, inks.gold, gilt)
    }
    lining.box(-2.65, 3.13, z, 0.262, 0.58, 5.48, inks.dark)
    lining.box(-2.65, 2.91, z, 0.28, 0.027, 5.48, inks.bronze, gilt)
  }
  return { west: lining.finish(), jambs, recessed }
}

export function estate(recessed = false) {
  const roof = tiledRoof(12.65, 10.35, 2.36)
  roof.rotation.y = Math.PI / 2
  roof.position.set(-1.78, 3.76, 0.7)
  const { west, jambs } = westChambers(recessed)
  const north = pavilion(5, true)
  north.position.z = -15.11
  const wings = new Group()
  const wing = pavilion(5, false)
  for (const side of [-1, 1]) {
    const flank = wing.clone()
    flank.rotation.y = (-side * Math.PI) / 2
    flank.position.set(side * 9.2, 0, -6)
    wings.add(flank)
  }
  const beyond = wing.clone()
  beyond.position.set(-1, 1.1, -24)
  beyond.scale.setScalar(1.4)
  wings.add(beyond)
  // Close the distant skyline when the spectator looks over the roofs.
  const outer = new Group()
  const ground = new Batch('Outer court')
  ground.box(0, -0.19, -3, 118, 0.31, 118, 0x958672, solid)
  for (const side of [-1, 1]) {
    const veranda = wing.clone()
    veranda.rotation.y = Math.PI
    veranda.position.set(side * 7, 0, 10.8)
    outer.add(veranda)
    for (const z of [-18, 4]) {
      const court = wing.clone()
      court.rotation.y = (-side * Math.PI) / 2
      court.position.set(side * 19, 0, z)
      outer.add(court)
    }
    const rear = wing.clone()
    rear.position.set(side * 14, 0, -26)
    outer.add(rear)
  }
  outer.add(ground.finish(false))
  outer.visible = false
  return { roof, west, north, wings, outer, jambs, recessed }
}
