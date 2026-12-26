import { Group } from 'three'
import { hall } from '../core/plan.ts'
import { Batch, gilt, inks, painting, silkPanel, solid } from './paint.ts'
import { flower } from './furniture.ts'
import { relief } from './gilding.ts'
import { column } from './column.ts'
import { railMember } from './joinery.ts'

const goldRelief = silkPanel([666, 524, 812, 524, 666, 573, 812, 573])

// One four-leaf door pattern shared by the long wall, its end and the halls
// in the distance. The lower inset uses the small gold relief from sheet 07.
export function doorWall(length: number, count: number, detail = true) {
  const b = new Batch('Vermilion lattice doors')
  const span = length / count
  b.box(0, 1.68, -0.11, length, 3.36, 0.17, inks.dark)
  b.box(0, 0.079, 0, length, 0.158, 0.25, 0x8a7b72, solid)
  b.box(0, 0.175, 0, length, 0.054, 0.263, 0xb9a492, solid)
  b.box(0, 2.99, 0.015, length, 0.168, 0.25, inks.post)
  b.box(0, 3.28, -0.05, length, 0.43, 0.15, inks.red)
  for (let j = 0; j < count; j++) {
    const m = (j - (count - 1) / 2) * span
    for (let n = 0; n < 4; n++) {
      const x = m + ((n - 1.5) * span) / 4
      const w = span / 4 - 0.022
      b.box(x, 1.55, 0.012, w, 2.68, 0.076, 0x7e3024)
      b.box(x, 2.063, 0.063, w - 0.073, 1.49, 0.05, inks.paper, solid)
      b.box(x, 0.592, 0.075, w - 0.122, 0.648, 0.039, inks.red)
      for (const y of [1.053, 1.301, 2.845, 0.254]) {
        b.box(x, y, 0.079, w, 0.067, 0.073, inks.red)
      }
      for (const s of [-1, 1]) b.box(x + s * w * 0.45, 1.555, 0.078, 0.065, 2.64, 0.075, inks.red)
      b.box(x, 1.18, 0.093, w - 0.1, 0.172, 0.041, inks.dark)
      if (!detail) continue
      b.add(goldRelief, painting, 0xfff0d8, x, 1.18, 0.115, w - 0.113, 0.156, 1)
      for (const k of [-1, 1]) {
        b.box(x + k * w * 0.346, 0.639, 0.089, 0.016, 0.68, 0.026, inks.light)
        b.box(x + k * w * 0.26, 2.063, 0.104, 0.022, 1.49, 0.027, inks.red)
        for (const sign of [-1, 1]) {
          b.box(x + k * w * 0.34, 2.063 + sign * 0.319, 0.108, w * 0.16, 0.021, 0.029, inks.red)
          b.box(x + k * w * 0.124, 2.063 + sign * 0.568, 0.109, 0.021, 0.355, 0.031, inks.red)
        }
      }
      for (const s of [-1, 1])
        for (const off of [0.393, 0.527, 0.654]) {
          b.box(x, 2.063 + s * off, 0.105, w - 0.08, 0.023, 0.028, inks.red)
        }
      if (n === 1 || n === 2) {
        const x1 = x + (n === 1 ? 1 : -1) * (w / 2 - 0.041)
        b.box(x1, 1.18, 0.136, 0.048, 0.425, 0.019, inks.gold, gilt)
        for (const y of [1.06, 1.303]) {
          b.box(x1 + (n === 1 ? -0.04 : 0.04), y, 0.13, 0.126, 0.051, 0.029, inks.bronze, gilt)
          b.oval(x1, y, 0.152, 0.016, 0.016, 0.016, inks.gold, gilt)
        }
        b.box(x1, 1.17, 0.16, 0.018, 0.127, 0.037, 0xd49033, gilt)
      }
    }
    b.box(m - span * 0.5, 1.762, 0.077, 0.108, 3.21, 0.164, inks.post)
    b.box(m, 3.228, 0.052, span - 0.25, 0.213, 0.044, inks.dark)
    for (const s of [-1, 1]) {
      b.box(m, 3.228 + s * 0.106, 0.081, span - 0.212, 0.012, 0.013, inks.gold, gilt)
      b.box(m + (s * (span - 0.214)) / 2, 3.228, 0.081, 0.01, 0.21, 0.013, inks.gold, gilt)
    }
    if (detail) flower(b, m, 3.226, 0.085, 0.082)
  }
  b.box(length / 2, 1.762, 0.077, 0.108, 3.21, 0.164, inks.post)
  b.shadow(0, 0.12, length * 1.55, 0.99, 0.42)
  return b.finish()
}

export function doors() {
  const wall = doorWall(hall.bay * 4, 4)
  wall.rotation.y = Math.PI / 2
  wall.position.set(hall.wall - 0.12, 0, (hall.front + hall.end) / 2)
  const rear = doorWall(5.35, 2)
  rear.rotation.y = Math.PI
  rear.position.z = hall.front + 0.12
  return { wall, rear }
}

export function railing(detailed = false) {
  const b = new Batch('Garden rail and columns')
  const box = detailed ? railMember.bind(undefined, b) : b.box.bind(b)
  const { rail: x, end, bay } = hall
  for (let i = 0; i <= 4; i++) {
    const z = end + i * bay
    if (detailed) column(b, x, z, 3.65, 0.147, 0.244, 0.389)
    else {
      b.cyl(x, 1.99, z, 0.147, 3.32, inks.post)
      b.cyl(x, 0.054, z, 0.244, 0.108, 0x95837a, solid)
      b.cyl(x, 0.126, z, 0.217, 0.058, 0xb5a28d, solid)
      b.oval(x, 0.237, z, 0.223, 0.119, 0.223, 0xc9b5a1)
      b.cyl(x, 0.334, z, 0.203, 0.048, 0x887465, solid)
      b.cyl(x, 0.372, z, 0.183, 0.033, 0xcfba97, solid)
    }
    b.cyl(x, 0.4, z, 0.157, 0.042, inks.dark)
    b.cyl(x, 3.157, z, 0.176, 0.138, inks.dark)
    b.cyl(x, 3.143, z, 0.177, 0.017, inks.bronze, gilt)
    b.shadow(x, z, 1.28, 1.28, 0.55)
    b.shadow(x, z, 0.73, 0.73, 0.43)
    if (i === 4) break
    for (const side of [-1, 1]) {
      const p = z + bay / 2 + side * (bay / 2 - 0.292)
      box(x, 0.451, p, 0.127, 0.902, 0.133, inks.red)
      box(x, 0.902, p, 0.148, 0.055, 0.151, inks.light)
      box(x, 0.864, p, 0.138, 0.029, 0.142, inks.dark)
    }
    for (const y of [0.123, 0.665, 0.806])
      box(
        x,
        y,
        z + bay / 2,
        0.086,
        y > 0.8 ? 0.09 : 0.06,
        bay - 0.39,
        y > 0.8 ? inks.light : inks.red,
      )
    for (let n = 0; n < 5; n++) {
      const l = (bay - 0.58) / 5,
        p = z + 0.29 + l * (n + 0.5)
      for (const s of [-1, 1]) {
        box(x, 0.392, p + s * l * 0.393, 0.053, 0.371, 0.043, inks.red)
        box(x, 0.392 + s * 0.178, p, 0.053, 0.037, l * 0.79, inks.red)
        box(x, 0.39 + s * 0.222, p, 0.052, 0.11, 0.042, inks.red)
      }
      box(x, 0.737, p, 0.05, 0.155, 0.045, inks.dark)
      box(x, 0.391, p + l / 2, 0.036, 0.041, 0.118, inks.dark)
    }
  }
  return b.finish()
}

export function roof(detailed = false) {
  const b = new Batch('Covered gallery')
  const { end, front, bay } = hall,
    mid = (end + front) / 2
  for (const s of [-1, 1]) {
    b.box(s * 1.45, 3.922, mid, 3.15, 0.156, 11.63, 0x452222, undefined, 0, -s * 0.235)
    for (let i = 0; i <= 37; i++) {
      b.box(
        s * 1.455,
        3.827,
        end - 0.21 + i * 0.307,
        3.15,
        0.074,
        0.063,
        0x8c3922,
        undefined,
        0,
        -s * 0.235,
      )
    }
    b.box(s * 2.65, 3.42, mid, 0.174, 0.252, 11.6, inks.red)
  }
  for (let i = 0; i <= 4; i++) {
    const z = end + i * bay
    b.box(0, 3.348, z, 5.64, 0.428, 0.227, 0x66271e)
    b.box(0, 2.993, z, 5.51, 0.328, 0.217, 0x752a21)
    for (const y of [2.859, 3.124]) b.box(0, y, z + 0.111, 5.32, 0.016, 0.01, 0xd39147, gilt)
    b.box(0, 2.828, z, 5.47, 0.048, 0.249, inks.dark)
    for (const s of [-1, 1]) {
      b.box(s * 2.454, 3.173, z, 0.455, 0.163, 0.24, inks.red)
      b.box(s * 2.367, 3.086, z, 0.3, 0.104, 0.15, inks.dark)
      b.box(s * 2.253, 3.17, z, 0.417, 0.078, 0.16, inks.red, undefined, 0, -s * 0.64)
      b.box(s * 2.452, 3.158, z + 0.121, 0.45, 0.014, 0.011, inks.gold, gilt)
      b.box(s * 2.36, 2.73, z, 0.55, 0.17, 0.22, inks.red)
      b.box(s * 2.5, 2.55, z, 0.26, 0.22, 0.2, inks.red)
      b.box(s * 2.26, 2.665, z, 0.502, 0.088, 0.16, inks.dark, undefined, 0, -s * 0.686)
      b.box(s * 2.306, 2.771, z + 0.112, 0.38, 0.018, 0.009, inks.gold, gilt)
      b.box(s * 2.46, 2.625, z + 0.112, 0.018, 0.308, 0.009, inks.gold, gilt)
    }
    if (detailed) {
      // The same motif is centred on both faces of the lower tie beam.
      // Keep every layer within the depth of the moulding at its foot.
      for (const side of [-1, 1]) {
        relief(b, 0, 2.991, z + side * 0.111, 1.79, 0.244, side > 0)
        if (side < 0) {
          for (const y of [2.859, 3.124]) b.box(0, y, z - 0.111, 5.32, 0.016, 0.01, 0xd39147, gilt)
        }
        for (const end of [-1, 1]) {
          const at = side * 0.114 + z
          const corner = (length: number, height: number, width: number, depth: number) =>
            b.box(end * (2.38 - length), 2.99 + height, at, width, depth, 0.008, 0xc78839, gilt)
          corner(0, 0, 0.012, 0.268)
          for (const k of [-1, 1]) {
            corner(0.114, k * 0.074, 0.218, 0.013)
            corner(0.219, k * 0.103, 0.013, 0.057)
            corner(0.048, k * 0.05, 0.012, 0.049)
            corner(0.109, k * 0.027, 0.13, 0.012)
            corner(0.169, k * 0.049, 0.011, 0.048)
          }
        }
      }
      continue
    }
    flower(b, 0, 2.991, z + 0.118, 0.109)
    for (const s of [-1, 1])
      for (let j = 0; j < 6; j++) {
        b.oval(
          s * (j * 0.105 + 0.15),
          2.99 + Math.sin(j * 1.42) * 0.04,
          z + 0.117,
          0.079,
          0.021,
          0.013,
          0xd59341,
          gilt,
          s * (j % 2 === 1 ? 0.43 : -0.45),
        )
      }
  }
  const g = new Group()
  g.add(b.finish())
  return g
}
