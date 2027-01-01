// Operator-side image measurements. Only decoded personal PNGs and
// delivered body signals enter this module. No camera matrices, depth
// buffer, entity names or scene coordinates are available here.
import type { Personal } from '../physical/senses.ts'
import type { Vec } from '../physical/schema.ts'
import type { UV } from '../perception/projection.ts'

export type Patch = {
  frame: number
  pixels: number
  box: [number, number, number, number]
  uv: UV
  estimate: Vec
  bearing: number
}

// Hue in degrees. Ignore highlights and shadows with little colour.
function hue(r: number, g: number, b: number) {
  const max = Math.max(r, g, b),
    range = max - Math.min(r, g, b)
  if (max < 72 || range < 0.68 * max) return -1000
  return (
    ((max === r ? (g - b) / range : max === g ? (b - r) / range + 2 : (r - g) / range + 4) * 60 +
      360) %
    360
  )
}
export function findPatch(rgba: Uint8ClampedArray, width: number, height: number, wanted = 352) {
  if (rgba.length !== width * height * 4) throw Error('Unexpected image dimensions')
  const mask = new Uint8Array(width * height)
  for (let i = 0; i < mask.length; i++) {
    const k = i * 4,
      h = hue(rgba[k], rgba[k + 1], rgba[k + 2]),
      delta = Math.abs(wanted - h)
    if (h >= 0 && Math.min(delta, 360 - delta) < 7.5) mask[i] = 1
  }
  let count = 9,
    box: Patch['box'] | undefined
  for (let i = 0; i < mask.length; i++) {
    if (!mask[i]) continue
    const cells = [i]
    let l = width,
      r = 0,
      t = height,
      b = 0
    mask[i] = 0
    for (const p of cells) {
      const x = p % width,
        y = Math.floor(p / width)
      l = Math.min(l, x)
      r = Math.max(r, x)
      t = Math.min(t, y)
      b = Math.max(b, y)
      for (const next of [p - width, p + width, p - 1, p + 1]) {
        if (mask[next] && Math.abs((next % width) - x) <= 1) {
          mask[next] = 0
          cells.push(next)
        }
      }
    }
    if (cells.length > count) {
      count = cells.length
      box = [l, t, r, b]
    }
  }
  return box ? { box, pixels: count } : null
}

export function viewRay(person: Personal, uv: UV) {
  const { image, body } = person
  if (!image || !body) throw Error('Missing private image or posture')
  const joint = (name: string) => body.joints.find((j) => j.name === name)?.angle ?? 0
  const pitch = Math.atan2(-body.up[2], body.up[1])
  const angle = pitch + joint('eyePitch')
  const yaw = joint('look') + joint('eyeYaw')
  const scale = 2 * Math.tan((57 * Math.PI) / 360)
  const x = ((0.5 - uv[0]) * scale * image.width) / image.height,
    y = (0.5 - uv[1]) * scale
  const down = Math.sin(angle) - y * Math.cos(angle)
  const ahead = Math.cos(angle) + y * Math.sin(angle)
  const left = x * Math.cos(yaw) + ahead * Math.sin(yaw)
  const forward = ahead * Math.cos(yaw) - x * Math.sin(yaw)
  // Approximate erect eye height and forward offset at ordinary stature.
  const height = 1.52 + 0.076 * Math.cos(pitch) - 0.089 * Math.sin(pitch)
  const origin = 0.016 + 0.076 * Math.sin(pitch) + 0.089 * Math.cos(pitch)
  return { left, forward, down, height, origin }
}

export function sight(person: Personal, pixels: Uint8ClampedArray, wanted = 352): Patch | null {
  const { image, body } = person
  if (!image || !body) return null
  const hit = findPatch(pixels, image.width, image.height, wanted)
  if (!hit) return null
  // Aim inside the upper third. A pixel reach can use the surface at
  // that exposure. The other two drives use a monocular estimate with
  // a prior for small items resting on a waist-high surface.
  const [l, t, r, b] = hit.box
  const uv: UV = [(l + r + 1) / (2 * image.width), (t + 0.35 * (b - t + 1)) / image.height]
  const ray = viewRay(person, uv)
  if (ray.down < 0.04) return null
  const y = 1.09
  const distance = (ray.height - y) / ray.down
  const estimate: Vec = [ray.left * distance, y, ray.origin + ray.forward * distance]
  return { ...hit, uv, estimate, bearing: Math.atan2(estimate[0], estimate[2]), frame: image.frame }
}
