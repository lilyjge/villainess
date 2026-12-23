import { Batch, gilt, inks } from './paint.ts'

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
