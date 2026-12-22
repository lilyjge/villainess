import { Vector3 } from 'three'
import { hall, hook } from '../core/plan.ts'
import { Batch, gilt, inks, painting, silkPanel, solid } from './paint.ts'

export function flower(b: Batch, x: number, y: number, z: number, s: number) {
  for (let i = 0; i < 8; i++) {
    const t = (i * Math.PI) / 4
    b.oval(
      x + s * 0.6 * Math.sin(t),
      y + s * 0.6 * Math.cos(t),
      z,
      s * 0.215,
      s * 0.46,
      s * 0.115,
      i % 2 ? 0xd6923a : 0xf0b75b,
      gilt,
      -t,
    )
  }
  b.oval(x, y, z + s * 0.1, s * 0.32, s * 0.32, s * 0.18, inks.gold, gilt)
}
export function privacyScreen() {
  const b = new Batch('Plum and sparrow screen')
  const h = hall.screen
  b.box(0, 1.02, 0, 1.32, 1.39, 0.063, 0xf2d6a6, solid)
  const paintingUV = silkPanel([135, 226, 508, 211, 134, 675, 507, 678])
  b.add(paintingUV, painting, 0xfff8ec, 0, 1.02, 0.032, 1.32, 1.39, 1)
  for (const s of [-1, 1]) {
    const x = s * 0.694
    b.box(x, 0.945, 0, 0.095, 1.74, 0.11, inks.red)
    b.box(x, 0.106, 0, 0.158, 0.175, 0.455, inks.dark)
    b.box(x, 0.181, 0, 0.163, 0.045, 0.46, inks.red)
    b.box(x, 0.154, 0, 0.162, 0.012, 0.456, inks.bronze, gilt)
    b.box(x, 1.797, 0, 0.122, 0.099, 0.133, inks.red)
    b.oval(x, 1.8, s * 0.069, 0.022, 0.022, 0.01, inks.gold, gilt)
    for (const f of [-1, 1]) {
      b.box(x, 0.26, f * 0.111, 0.079, 0.266, 0.085, inks.red, undefined, 0, 0, -f * 0.69)
      b.box(x - s * 0.037, 1.016, f * 0.056, 0.009, 1.413, 0.01, inks.gold, gilt)
      b.box(s * 0.641, 1.68, f * 0.039, 0.012, 0.081, 0.011, inks.dark)
      b.box(s * 0.597, 1.64, f * 0.039, 0.106, 0.012, 0.011, inks.dark)
    }
    b.shadow(x, 0, 0.67, 0.66, 0.33)
  }
  for (const [y, h] of [
    [0.219, 0.065],
    [0.307, 0.066],
    [1.735, 0.069],
    [1.79, 0.032],
  ]) {
    b.box(0, y, 0, 1.39, h, 0.098, inks.red)
  }
  for (const s of [-1, 1]) {
    for (const y of [0.336, 1.702]) b.box(0, y, 0.051 * s, 1.309, 0.011, 0.008, inks.gold, gilt)
  }
  for (let i = 0; i < 15; i++) b.box((i - 7) * 0.085, 0.258, 0, 0.027, 0.091, 0.055, inks.dark)
  b.oval(0, 1.802, 0, 0.278, 0.142, 0.052, inks.red)
  b.oval(0, 1.816, 0, 0.192, 0.14, 0.05, inks.red)
  for (const f of [-1, 1]) {
    flower(b, 0, 1.858, 0.055 * f, 0.067)
    for (const s of [-1, 1]) {
      let prev = new Vector3(s * 0.055, 1.828, 0.061 * f)
      for (let i = 0; i < 16; i++) {
        const t = (i / 15) * 6.5,
          k = 0.075 - i * 0.0034
        const v = new Vector3(
          s * (0.173 - Math.cos(t) * k),
          1.847 + Math.sin(t) * k * 0.67,
          0.061 * f,
        )
        b.stem(prev, v, 0.006, inks.gold, gilt)
        prev = v
      }
    }
  }
  b.shadow(0, 0, 2.25, 0.85, 0.22)
  const g = b.finish()
  g.position.set(h.x, 0, h.z)
  return g
}

export function offeringStand() {
  const { stand: s } = hall,
    b = new Batch('Lacquer sachet stand')
  for (const ix of [-1, 1])
    for (const iz of [-1, 1]) {
      const x = ix * 0.26,
        z = iz * 0.185
      b.box(x, 0.392, z, 0.055, 0.744, 0.058, inks.red)
      b.box(x, 0.072, z, 0.062, 0.014, 0.064, inks.gold, gilt)
      b.box(x, 0.032, z, 0.069, 0.064, 0.074, inks.dark)
      b.shadow(x, z, 0.28, 0.28, 0.42)
      b.box(x, 0.716, z, 0.078, 0.097, 0.076, inks.dark)
    }
  b.box(0, 0.233, 0, 0.59, 0.026, 0.426, inks.dark)
  b.box(0, 0.706, 0, 0.58, 0.086, 0.414, inks.red)
  b.box(0, 0.78, 0, s.width, 0.055, s.depth, inks.dark)
  b.box(0, 0.812, 0, s.width - 0.012, 0.016, s.depth - 0.01, 0xac5035)
  b.box(0, 0.782, 0, s.width + 0.003, 0.008, s.depth + 0.003, inks.gold, gilt)
  b.box(0, 0.747, 0, 0.6, 0.015, 0.43, inks.bronze, gilt)
  for (const f of [-1, 1]) flower(b, 0, 0.705, 0.21 * f, 0.03)
  b.shadow(0, 0, 1.2, 0.9, 0.28)
  // The hook keeps the carrying loop within reach, clear of the stand top.
  const hz = hook.z - s.z,
    y = hook.y
  b.cyl(0, 0.836, -0.075, 0.089, 0.03, inks.bronze, gilt)
  b.cyl(0, 0.853, -0.075, 0.066, 0.017, inks.gold, gilt)
  b.cyl(0, 0.994, -0.075, 0.012, 0.286, 0xb27030, gilt)
  b.stem(
    new Vector3(0, y - 0.007, -0.075),
    new Vector3(0, y - 0.007, hz + 0.008),
    0.009,
    inks.gold,
    gilt,
  )
  b.oval(0, y - 0.007, hz + 0.008, 0.01, 0.01, 0.012, inks.gold, gilt)
  b.oval(0, y, -0.075, 0.03, 0.024, 0.025, inks.gold, gilt)
  const g = b.finish()
  g.position.set(s.x, 0, s.z)
  return g
}
