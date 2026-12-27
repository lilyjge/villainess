import { TorusGeometry } from 'three'
import type { Group } from 'three'
import { Batch, gilt, inks, painting, silkPanel, solid } from './paint.ts'
import { fretwork } from './joinery.ts'
import { column } from './column.ts'
import { flower } from './furniture.ts'
import { caseParts, top } from '../world/geometry.ts'
import type { Box, Chest, Item, Panel } from '../world/types.ts'

export function table(t: Box) {
  const { width: w, depth: d, height: h } = t,
    b = new Batch('Lacquer table')
  const leg = Math.min(0.064, 0.14 * d, 0.1 * w)
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const x = i * (w / 2 - leg),
        z = j * (d / 2 - leg)
      b.box(x, (h - 0.06) / 2, z, leg, h - 0.06, leg, inks.red)
      b.box(x, 0.035, z, leg * 1.2, 0.07, leg * 1.2, inks.dark)
      b.box(x, 0.071, z, leg * 1.2, 0.008, leg * 1.2, inks.bronze, gilt)
      b.shadow(x, z, 0.32, 0.32)
    }
  b.box(0, h - 0.03, 0, w, 0.06, d, inks.red)
  b.box(0, h - 0.047, 0, w + 0.001, 0.008, d + 0.001, inks.bronze, gilt)
  b.box(0, h - 0.105, 0, w - leg * 1.4, 0.09, d - leg * 1.4, inks.dark)
  b.box(0, 0.23, 0, w - leg * 1.6, 0.029, d - leg * 1.6, inks.dark)
  for (const j of [-1, 1]) flower(b, 0, h - 0.102, j * (d / 2 - leg * 0.7), 0.03)
  b.shadow(0, 0, w * 1.55, d * 1.7)
  const group = b.finish()
  group.position.set(t.x, t.y, t.z)
  return group
}

export function chest(c: Chest) {
  const b = new Batch('Case'),
    cover = new Batch('Hinged cover')
  const { width: w, depth: d, height: h, rim: r } = c
  for (const part of caseParts(c)) {
    b.box(
      part.x - c.x,
      part.y - c.y + part.height / 2,
      part.z - c.z,
      part.width,
      part.height,
      part.depth,
      part.height === r ? 0x75322c : 0x68312a,
    )
  }
  for (const j of [-1, 1]) {
    const z = j * (d / 2 + 0.0002)
    b.box(0, r, z, w, r * 0.5, 0.0005, inks.bronze, gilt)
    for (const i of [-1, 1]) {
      b.box(i * (w / 2 - r), h / 2, z, 2 * r, h, 0.0005, inks.bronze, gilt)
      b.oval(i * (w / 2 - r), h * 0.8, z, r * 0.33, r * 0.33, 0.001, inks.gold, gilt)
    }
  }
  b.box(0, h - 0.018, d / 2, 0.048, 0.036, 0.003, inks.bronze, gilt)
  b.oval(0, h - 0.018, d / 2 + 0.002, 0.007, 0.007, 0.003, inks.gold, gilt)
  cover.box(0, r / 2, d / 2, w, r, d, 0x8d3325)
  for (const i of [-1, 1]) {
    cover.box(i * (w / 2 - 0.014), r, d / 2, 0.003, 0.0005, d - 0.024, inks.gold, gilt)
    cover.box(0, r, d / 2 + i * (d / 2 - 0.014), w - 0.024, 0.0005, 0.003, inks.gold, gilt)
  }
  cover.cyl(0, r, d / 2, d * 0.15, 0.001, inks.bronze, gilt)
  cover.cyl(0, r + 0.0004, d / 2, d * 0.12, 0.001, 0x873728)
  const base = b.finish(),
    lid = cover.finish(false)
  base.position.set(c.x, c.y, c.z)
  lid.position.set(c.x, top(c), c.z - d / 2)
  return { base, lid }
}

const plum = silkPanel([135, 226, 508, 211, 134, 675, 507, 678])
export function panel(p: Panel, align = false, detailed = false): Group {
  if (align && p.depth > p.width) {
    const rail = p.rail && { ...p.rail, closed: -p.rail.closed, opened: -p.rail.opened }
    const wing = panel({ ...p, width: p.depth, depth: p.width, rail }, false, detailed)
    wing.rotation.y = Math.PI / 2
    return wing
  }
  const { width: w, height: h, depth: d } = p,
    b = new Batch('Partition')
  if (p.finish === 'sill') {
    b.box(0, h / 2, 0, w, h, d, inks.dark, solid)
    const base = b.finish()
    base.position.set(p.x, p.y, p.z)
    return base
  }
  if (p.finish === 'column') {
    const diameter = Math.min(w, d)
    if (detailed && h > 0.5)
      column(b, 0, 0, h, 0.3625 * diameter, 0.5 * diameter, Math.min(diameter * 0.8, h * 0.39))
    else {
      b.cyl(0, h / 2, 0, 0.3625 * diameter, h, inks.post)
      b.cyl(0, 0.11, 0, 0.5 * diameter, 0.22, inks.stone, solid)
    }
    b.cyl(0, h - 0.3, 0, 0.415 * diameter, 0.085, inks.bronze, gilt)
    const post = b.finish()
    post.position.set(p.x, p.y, p.z)
    return post
  }
  if (detailed && p.finish === 'lattice' && w >= 0.53 && h >= 1.6 && d >= 0.028) {
    fretwork(b, p)
    const group = b.finish(p.open === undefined && !p.rail)
    group.position.set(p.x, p.y, p.z)
    return group
  }
  const border = Math.min(w, h) * 0.044
  // On a recessed pull, the collision face is the outer lip. The
  // lattice must sit behind it in both colour and depth passes.
  const inset = p.rail?.pull === undefined ? 0 : Math.min(0.01, d * 0.2)
  b.box(0, h / 2, 0, w, h, d - inset * 2, p.finish === 'plaster' ? 0xeee0ca : inks.red, solid)
  for (const j of [-1, 1]) {
    const z = j * (d / 2 - inset + 0.0004)
    if (p.finish === 'silk') {
      b.add(
        plum,
        painting,
        0xfff9ee,
        0,
        h / 2,
        z,
        w - 2 * border,
        h - 2 * border,
        1,
        j > 0 ? 0 : Math.PI,
      )
    } else if (p.finish === 'lattice') {
      b.box(0, h * 0.63, z, w * 0.86, h * 0.57, 0.0005, inks.paper, solid)
      for (const i of [-1, 1]) {
        b.box(i * w * 0.43, h * 0.63, z * 1.018, 0.038, h * 0.58, 0.002, inks.dark)
        b.box(0, h * (0.63 + i * 0.29), z * 1.018, w * 0.89, 0.046, 0.002, inks.dark)
        b.box(i * w * 0.37, h * 0.18, z * 1.015, 0.018, h * 0.23, 0.002, inks.dark)
        b.box(0, h * (0.18 + i * 0.115), z * 1.015, w * 0.75, 0.018, 0.002, inks.dark)
      }
      flower(b, 0, h * 0.18, z, Math.min(w, h) * 0.066)
      for (let i = -2; i <= 2; i++) {
        b.box(i * w * 0.155, h * 0.63, z * 1.016, 0.027, h * 0.58, 0.001, inks.red)
        b.box(0, h * (0.63 + i * 0.108), z * 1.016, w * 0.86, 0.027, 0.001, inks.dark)
      }
    } else {
      b.box(0, h * 0.93, z, w, h * 0.14, 0.001, inks.dark)
      b.box(0, h * 0.086, z, w, h * 0.172, 0.001, inks.stone)
      for (const i of [-1, 1]) {
        const x = i * w * 0.41
        b.box(x, h * 0.52, z * 1.015, w * 0.18, h * 0.96, 0.003, inks.post)
        for (const k of [0.14, 0.85, 0.89])
          b.box(x, h * k, z * 1.04, w * 0.185, 0.023, 0.001, inks.bronze, gilt)
        b.box(x, h * 0.06, z * 1.04, w * 0.18, h * 0.12, 0.001, inks.dark)
      }
      b.box(0, h * 0.84, z * 1.05, w, 0.04, 0.001, inks.dark)
    }
    if (p.finish === 'silk' || p.finish === 'lattice') {
      for (const i of [-1, 1]) {
        b.box(
          i * (w / 2 - border * 0.78),
          h / 2,
          z,
          border * 0.14,
          h - border,
          0.001,
          inks.gold,
          gilt,
        )
        b.box(
          0,
          h / 2 + i * (h / 2 - border * 0.78),
          z,
          w - border,
          border * 0.14,
          0.001,
          inks.gold,
          gilt,
        )
      }
    }
  }
  if (p.rail)
    for (const sign of [-1, 1]) {
      const x =
        Math.sign(p.rail.closed - p.rail.opened) *
        (p.rail.pull === undefined ? w * 0.34 : w / 2 - p.rail.pull)
      const y = Math.min(1.21, h * 0.58)
      if (inset) {
        const z = sign * (d / 2 - inset / 2)
        b.box(x, y, z, 0.056, 0.235, inset, inks.bronze, gilt)
        b.box(x, y, sign * (d / 2 + 0.0002), 0.036, 0.185, 0.0004, inks.black)
        for (const i of [-1, 1])
          b.box(x, y + i * 0.105, sign * (d / 2 + 0.0002), 0.011, 0.011, 0.0005, inks.gold, gilt)
        continue
      }
      b.box(x, y, (sign * d) / 2, 0.058, 0.25, 0.001, inks.dark)
      b.box(x, y, sign * (d / 2 + 0.0004), 0.031, 0.19, 0.001, inks.bronze, gilt)
    }
  const group = b.finish(p.open === undefined && !p.rail)
  group.position.set(p.x, p.y, p.z)
  return group
}

const ring = new TorusGeometry(0.46, 0.04, 10, 48)
export function portable(item: Item, close = false) {
  const { width: w, height: h, depth: d, color } = item
  const b = new Batch('Portable')
  if (item.finish === 'fruit') {
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5
      b.oval(
        w * 0.11 * Math.cos(a),
        h * 0.45,
        d * 0.11 * Math.sin(a),
        w * 0.39,
        h * 0.45,
        d * 0.39,
        color,
      )
    }
    b.cyl(0, h * 0.91, 0, w * 0.026, h * 0.18, 0x563920)
    b.oval(w * 0.17, h * 0.94, 0, w * 0.2, h * 0.032, d * 0.09, 0x679135, solid, 0.18)
    return b.finish(false)
  }
  if (item.finish === 'coil') {
    for (let i = 0; i < 3; i++)
      b.add(ring, solid, color, 0, ((i + 0.5) * h) / 3, 0, w, d, h / 0.24, 0, 0, Math.PI / 2)
    return b.finish()
  }
  // In a close spectator shot keep the folding edges, binding and
  // fastener at distinct heights, inside the original volume. Old eye
  // exposures retain their exact silhouette and pattern below.
  if (close && item.finish === 'pleated' && !item.pigment && !item.shape) {
    b.box(0, h / 2, 0, w * 0.997, h * 0.81, d * 0.87, color, solid)
    for (const i of [-1, 1]) {
      b.box(0, h / 2, i * d * 0.456, w, h * 0.948, d * 0.082, inks.dark)
      for (let n = 1; n < 7; n++)
        b.box(0, h / 2, i * d * 0.063 * n, w * 0.99, h * 0.888, d * 0.03, 0xc18a4a)
    }
    b.cyl(-w * 0.426, h / 2, 0, Math.min(w * 0.07, d * 0.155), h, inks.gold, gilt)
    b.box(-w * 0.275, h / 2, 0, w * 0.062, h, d, inks.red)
    return b.finish()
  }
  if (item.shape === 'cylinder') {
    const tip = item.pigment ? Math.min(h * 0.18, w * 0.87) : 0
    b.cyl(0, tip + (h - tip) / 2, 0, w / 2, h - tip, color, solid)
    if (item.pigment) b.cyl(0, tip / 2, 0, w * 0.23, tip, item.pigment.color, solid)
  } else if (item.pigment) {
    const tip = Math.min(h * 0.23, 0.014)
    b.box(0, tip + (h - tip) / 2, 0, w, h - tip, d, color, solid)
    b.box(0, tip / 2, 0, w * 0.53, tip, d * 0.53, item.pigment.color, solid)
  } else b.box(0, h / 2, 0, w, h, d, color, solid)
  if (item.finish === 'pleated') {
    for (const i of [-1, 1]) {
      b.box(0, h * 0.5, i * d * 0.46, w, h * 1.01, d * 0.08, inks.dark)
      for (let n = 1; n < 7; n++)
        b.box(0, h * 0.5, i * d * 0.071 * n, w * 0.985, h * 1.005, d * 0.035, 0xc18a4a)
    }
    b.cyl(-w * 0.426, h * 0.5, 0, d * 0.155, h * 1.02, inks.gold, gilt)
    b.box(-w * 0.275, h / 2, 0, w * 0.062, h * 1.03, d * 1.01, inks.red)
  }
  if (item.finish === 'polished') {
    for (const y of [0.12, 0.82])
      b.box(0, h * y, 0, w * 1.01, h * 0.04, d * 1.01, inks.bronze, gilt)
    b.cyl(0, h, 0, d * 0.19, 0.0005, inks.gold, gilt)
  }
  return b.finish(close)
}
