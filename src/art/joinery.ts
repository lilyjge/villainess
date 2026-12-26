// Dimensions and grille proportions follow the two leaves on palace sheet 07.
// The same construction fits a moving panel or a row of fixed lights.
import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three'
import { Batch, gilt, inks, random, textureCanvas } from './paint.ts'
import { relief } from './gilding.ts'
import type { Panel } from '../world/types.ts'

type Line = [number, number, number, number]

// Read the members and the darkening on the paper from the same drawing.
// Each end of the grille is a mirror of the other about the centre light.
function pattern() {
  const lines: Line[] = [
    [0.19, 0.21, 0.19, 0.79],
    [0.81, 0.21, 0.81, 0.79],
    [0, 0.5, 0.19, 0.5],
    [0.81, 0.5, 1, 0.5],
  ]
  for (const top of [true, false]) {
    const v = (y: number) => (top ? y : 1 - y)
    for (let i = 0; i < 3; i++) {
      const from = v(0.07 * i),
        to = v(0.07 * (i + 1))
      lines.push([0, to, 1, to])
      for (const x of i === 1 ? [0.125, 0.375, 0.625, 0.875] : [0.25, 0.5, 0.75])
        lines.push([x, from, x, to])
    }
    lines.push([0, v(0.278), 1, v(0.278)], [0.19, v(0.36), 0.81, v(0.36)])
    for (const x of [0.36, 0.64]) lines.push([x, v(0.21), x, v(0.278)])
    lines.push([0.5, v(0.278), 0.5, v(0.36)])
    for (const [a, b] of [
      [0, 0.19],
      [0.81, 1],
    ])
      lines.push([a, v(0.38), b, v(0.38)])
  }
  return lines
}
const grille = pattern()

function paper() {
  const rand = random(57)
  const map = textureCanvas(384, 960, (c) => {
    c.fillStyle = '#fff0d9'
    c.fillRect(0, 0, 384, 960)
    for (let i = 0; i < 24000; i++) {
      c.fillStyle = rand() < 0.52 ? '#b6916734' : '#fffdf4ac'
      c.fillRect(rand() * 384, rand() * 960, 0.3 + 1.7 * rand(), 0.6 + 3 * rand())
    }
    c.beginPath()
    c.rect(0, 0, 384, 960)
    for (const [x, y, u, v] of grille) {
      c.moveTo(x * 384, (1 - y) * 960)
      c.lineTo(u * 384, (1 - v) * 960)
    }
    for (const width of [60, 48, 38, 30, 24, 20, 18, 16]) {
      c.lineWidth = width
      c.strokeStyle = width > 30 ? '#5d310f0d' : '#511f181f'
      c.stroke()
    }
  })
  return new MeshStandardMaterial({ map, roughness: 0.91 })
}

// The wood is tinted per member. Long, broken grain runs along the piece
// even when the same section is turned ninety degrees for a horizontal rail.
function grain() {
  const rand = random(194)
  const map = textureCanvas(320, 1024, (c) => {
    c.fillStyle = '#e5dfd8'
    c.fillRect(0, 0, 320, 1024)
    for (let i = 0; i < 5500; i++) {
      const x = rand() * 330 - 5,
        y = rand() * 1430 - 420,
        length = 40 + rand() ** 2 * 770,
        bend = rand() * 6 - 3
      c.lineWidth = (i < 140 ? 16 : 2.1) * rand() + 0.4
      c.strokeStyle = rand() > 0.54 ? '#68342113' : '#fff8d545'
      c.beginPath()
      c.moveTo(x, y)
      c.bezierCurveTo(
        x + bend,
        y + 0.45 * length,
        x - 0.65 * bend,
        y + 0.55 * length,
        x,
        y + length,
      )
      c.stroke()
    }
    for (let i = 0; i < 26000; i++) {
      c.fillStyle = rand() < 0.54 ? '#64301d33' : '#fff1b543'
      c.fillRect(rand() * 320, rand() * 1024, 0.4 + rand() * 1.1, 1 + rand() ** 3 * 5)
    }
  })
  return new MeshStandardMaterial({ map, roughness: 0.49, metalness: 0.025 })
}

// A unit section with separate flat normals at the arrises. One geometry
// serves all sizes, both faces and both directions. Its bounds are exact.
function section() {
  const g = new BufferGeometry()
  const points = [
    [-0.41, 0.5],
    [0.41, 0.5],
    [0.5, 0.29],
    [0.5, -0.29],
    [0.41, -0.5],
    [-0.41, -0.5],
    [-0.5, -0.29],
    [-0.5, 0.29],
  ]
  const xyz: number[] = [],
    uv: number[] = [],
    faces: number[] = []
  for (let i = 0; i < points.length; i++) {
    const a = points[i],
      b = points[(i + 1) % points.length],
      k = xyz.length / 3
    for (const y of [-0.5, 0.5]) {
      xyz.push(a[0], y, a[1], b[0], y, b[1])
      uv.push(0, y + 0.5, 1, y + 0.5)
    }
    faces.push(k, k + 1, k + 2, k + 2, k + 1, k + 3)
  }
  for (const sign of [-1, 1]) {
    const base = xyz.length / 3
    for (const [x, z] of points) {
      xyz.push(x, 0.5 * sign, z)
      uv.push(x + 0.5, z + 0.5)
    }
    for (let i = 1; i + 1 < points.length; i++) {
      const next = base + i
      if (sign > 0) faces.push(base, next, next + 1)
      else faces.push(base, next + 1, next)
    }
  }
  g.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  g.setIndex(faces)
  g.computeVertexNormals()
  return g
}

const member = section()
let lacquer: MeshStandardMaterial | undefined
let light: MeshStandardMaterial | undefined

export function woodFinish() {
  return (lacquer ??= grain())
}

// The plane of the balustrade is YZ. Keep the long grain along the
// uprights and turn it with the handrail and horizontal returns.
export function railMember(
  b: Batch,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: number,
) {
  const flat = d > h
  b.add(
    member,
    woodFinish(),
    color,
    x,
    y,
    z,
    flat ? h : d,
    flat ? d : h,
    w,
    Math.PI / 2,
    flat ? Math.PI / 2 : 0,
  )
}

export function fretwork(b: Batch, p: Panel) {
  const { width: w, height: h, depth: d } = p
  const wood = woodFinish()
  const paperLight = (light ??= paper())
  const leaves = p.rail ? 1 : Math.min(6, Math.max(1, Math.round(w / (0.29 * h))))
  const span = w / leaves
  // Even the outside of a pull stays within the original slab. A room
  // divider seen exactly edge-on must still fully block the eye camera.
  const step = Math.min(d / 7.2, 0.009)
  const base = d / 2 - 3.4 * step
  // A track without a measured pull uses the same mounting point as
  // the plain panel (34 percent of the width from the centre).
  const pull = p.rail ? (p.rail.pull ?? 0.16 * w) : 0
  const stile = Math.min(0.2 * span, Math.max(span * 0.088, pull + 0.033))
  const width = span - 2 * stile
  const high = h * 0.568
  const bar = Math.min(0.029, width * 0.036, high * 0.022)
  const line = Math.min(stile * 0.17, 0.014)
  b.box(0, h / 2, 0, w, h, 2 * base, 0x6d2922, wood)
  for (const sign of [-1, 1]) {
    const z = (layer: number) => sign * (base + step * layer)
    function piece(
      x: number,
      y: number,
      width: number,
      height: number,
      layer: number,
      color: number,
      depth = 1,
    ) {
      const flat = width > height
      b.add(
        member,
        wood,
        color,
        x,
        y,
        z(layer),
        Math.min(width, height),
        Math.max(width, height),
        step * depth,
        0,
        flat ? Math.PI / 2 : 0,
      )
    }
    function molding(
      x: number,
      y: number,
      ww: number,
      hh: number,
      size: number,
      depth: number,
      tone: number,
    ) {
      for (const s of [-1, 1]) {
        piece(x + (s * ww) / 2, y, size, hh + size, depth, tone)
        piece(x, y + (s * hh) / 2, ww - size, size, depth, tone)
      }
    }
    for (let j = 0; j < leaves; j++) {
      const x = span * (j - (leaves - 1) / 2)
      const red = j % 2 ? 0x90382b : 0x943b2d
      // The paper backing is opaque and continuous with the panel.
      b.box(x, h * 0.638, z(0.08), width, high, step * 0.16, 0xffe9c3, paperLight)
      for (const [u, v, r, s] of grille) {
        const vertical = u === r
        const xx = x + width * ((u + r - 1) * 0.5)
        const yy = h * 0.638 + high * ((v + s - 1) * 0.5)
        piece(
          xx,
          yy,
          vertical ? bar : width * Math.abs(r - u),
          vertical ? high * Math.abs(s - v) : bar,
          vertical ? 1.14 : 1.05,
          vertical ? 0x812e24 : 0x793024,
          2.03,
        )
      }
      for (const s of [-1, 1]) piece(x + (s * (span - stile)) / 2, h / 2, stile, h, 1.24, red, 2.48)
      for (const [a, r] of [
        [0, 0.056],
        [0.278, 0.301],
        [0.341, 0.354],
        [0.922, 1],
      ]) {
        piece(x, (h * (a + r)) / 2, width, (r - a) * h, 1.06, red, 2.15)
      }
      molding(x, h * 0.638, width, high, line * 1.4, 2.27, 0x60221a)
      molding(x, h * 0.638, width + line * 2.3, high + line * 2.3, line * 0.7, 2.6, 0xb96040)
      // Raised bottom panel with a shadowed field, a fine fillet and
      // the gold relief traced from the approved fittings sheet.
      const hh = h * 0.222
      b.box(x, h * 0.167, z(0.33), width - 0.6 * line, hh - 0.6 * line, step * 0.7, 0x86332b, wood)
      molding(x, h * 0.167, width - 3 * line, hh - 3 * line, line * 1.4, 1.3, 0x6c271f)
      molding(x, h * 0.167, width - 5 * line, hh - 5 * line, line * 0.54, 1.59, 0xc37247)
      molding(x, h * 0.167, width, hh, line, 2.05, 0xac4b30)
      relief(b, x, h * 0.321, z(0.48), width - 0.4 * line, h * 0.04, sign > 0)
      molding(x, h * 0.321, width, h * 0.04, line * 0.88, 2.19, 0xaa5137)
    }
    if (p.rail) {
      const x = Math.sign(p.rail.closed - p.rail.opened) * (w / 2 - pull)
      const y = Math.min(1.21, h * 0.58)
      // A recessed slot with narrow brass lips and two inset studs.
      b.box(x, y, z(2.65), 0.055, 0.24, step * 0.47, inks.bronze, gilt)
      b.box(x, y, z(2.95), 0.035, 0.182, step * 0.22, 0x311712, wood)
      for (const s of [-1, 1]) {
        b.box(x + s * 0.02, y, z(3.1), 0.005, 0.204, step * 0.6, 0xd99a4b, gilt)
        b.box(x, y + s * 0.092, z(3.1), 0.037, 0.006, step * 0.6, 0xb98245, gilt)
        b.oval(x, y + s * 0.108, z(3.08), 0.0047, 0.0047, 0.32 * step, inks.gold, gilt)
      }
    }
  }
}
