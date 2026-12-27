// Revolve the stone drum on sheet 07. All posts use the same section and
// ornament, scaled to the measured footing and the individual shaft.
import {
  CylinderGeometry,
  LatheGeometry,
  MeshStandardMaterial,
  NoColorSpace,
  RepeatWrapping,
  Vector2,
} from 'three'
import { type Batch, inks, random, textureCanvas } from './paint.ts'
import { woodFinish } from './joinery.ts'

// Radius relative to the foot, height relative to the collar.
const profile = [
  [0, 0],
  [0.95, 0],
  [0.99, 0.012],
  [1, 0.032],
  [1, 0.17],
  [0.982, 0.197],
  [0.948, 0.209],
  [0.86, 0.212],
  [0.86, 0.231],
  [0.91, 0.247],
  [0.958, 0.317],
  [0.986, 0.42],
  [0.991, 0.515],
  [0.973, 0.591],
  [0.932, 0.665],
  [0.877, 0.735],
  [0.801, 0.796],
  [0.78, 0.818],
  [0.807, 0.835],
  [0.818, 0.86],
  [0.818, 0.95],
  [0.792, 0.97],
  [0.76, 0.982],
  [0.68, 1],
  [0, 1],
]
const petals = 12
function drum() {
  const g = new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    petals * 10,
  )
  // Keep the grain and relief at the same height on mouldings of very
  // different slopes, including the little hollow above the lower band.
  const uv = g.getAttribute('uv'),
    point = g.getAttribute('position')
  for (let i = 0; i < point.count; i++) {
    const y = point.getY(i)
    uv.setY(i, y)
    // Lower each valley by about 5 mm. The arch narrows toward the
    // collar and blends into the round ledge above and below the band.
    if (y <= 0.231 || y >= 0.818) continue
    const sector = Math.abs(((uv.getX(i) * petals) % 1) - 0.5)
    const span = Math.min(0.5, 0.96 * Math.sqrt(0.818 - y))
    const valley = 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, sector / span) ** 2)
    const falloff = Math.min(1, (y - 0.231) / 0.1, (0.818 - y) / 0.07)
    const scale = 1 - 0.023 * valley * falloff
    point.setXYZ(i, point.getX(i) * scale, y, point.getZ(i) * scale)
  }
  g.computeVertexNormals()
  // Lathe duplicates the first meridian to allow a UV seam.
  const normal = g.getAttribute('normal')
  for (let i = 0; i < profile.length; i++) {
    const j = point.count - profile.length + i
    for (const axis of [0, 1, 2]) {
      const m = (normal.getComponent(i, axis) + normal.getComponent(j, axis)) * 0.5
      normal.setComponent(i, axis, m)
      normal.setComponent(j, axis, m)
    }
  }
  return g
}
const base = drum()
const shaft = new CylinderGeometry(1, 1, 1, 40)
function carving(height: boolean) {
  const tile = textureCanvas(256, 768, (c) => {
    const r = random(229)
    c.scale(2, 2)
    c.fillStyle = height ? '#999' : '#dcd0ba'
    c.fillRect(0, 0, 128, 384)
    for (const [y, h] of [
      [7, 5],
      [51, 11],
      [290, 20],
      [372, 12],
    ]) {
      const shade = c.createLinearGradient(0, y, 0, y + h)
      shade.addColorStop(0, '#47261900')
      shade.addColorStop(0.48, '#47261983')
      shade.addColorStop(1, '#47261900')
      c.fillStyle = shade
      c.fillRect(0, y, 128, h)
    }
    function incise(path: string, width = 2.4, high = false) {
      const outline = new Path2D(path)
      c.lineCap = c.lineJoin = 'round'
      c.lineWidth = width
      c.strokeStyle = height ? '#d1d1d1' : '#fff3d7cd'
      c.save()
      c.translate(-0.55, high ? -width * 0.76 : width * 0.76)
      c.stroke(outline)
      c.restore()
      c.strokeStyle = height ? '#393939' : '#624c3b81'
      c.stroke(outline)
    }
    incise('M 3 296 C 4 212 -9 120 64 66 C 137 120 124 212 125 296', 4)
    incise('M 10 299 C 11 214 -3 129 64 77 C 131 129 117 214 118 299', 2, true)
    incise('M64 302 L64 122 M 64 173 C42 157 45 129 64 107 C83 129 86 157 64 173 Z', 3)
    for (const mirror of [false, true]) {
      c.save()
      if (mirror) {
        c.translate(128, 0)
        c.scale(-1, 1)
      }
      incise('M64 256 C64 198 19 208 23 164 C29 180 56 169 64 208', 3, true)
      incise('M 64 280 C63 246 38 224 27 238 C16 251 35 265 40 250', 3)
      incise('M 64 210 Q44 182 37 184 M64 280 Q50 260 48 272 C46 284 58 280 54 275', 1.6)
      for (const y of [38, 345]) {
        c.save()
        c.translate(0, y)
        c.scale(1, y === 38 ? 0.6 : 1)
        incise('M64 -1 Q42 -22 21 -3 C39 4 35 13 14 13 Q5 12 0 7 M46 18 Q35 3 59 -7', 2.3)
        c.restore()
      }
      c.restore()
    }
    for (const y of [12, 47, 65, 289, 313, 320, 368]) incise('M -5 ' + y + ' H 133', 1.8)
    for (let i = 0; i < 21000; i++) {
      c.fillStyle = r() > 0.48 ? '#fff7e053' : '#6447363f'
      c.fillRect(r() * 128, r() * 384, 0.2 + r() * 1.45, 0.16 + r() * 1.7)
    }
  })
  tile.wrapS = RepeatWrapping
  tile.repeat.set(petals, 1)
  return tile
}
let stone: MeshStandardMaterial | undefined
function granite() {
  const bumpMap = carving(true)
  bumpMap.colorSpace = NoColorSpace
  return new MeshStandardMaterial({
    map: carving(false),
    roughness: 0.9,
    bumpMap,
    bumpScale: 0.0022,
  })
}
export function column(
  b: Batch,
  x: number,
  z: number,
  height: number,
  radius: number,
  foot: number,
  collar: number,
) {
  b.add(base, (stone ??= granite()), 0xd6ced0, x, 0, z, foot, collar, foot)
  b.add(
    shaft,
    woodFinish(),
    inks.post,
    x,
    (height + collar) / 2,
    z,
    radius,
    height - collar,
    radius,
  )
}
