// Spectator finishes for the existing lime walls, gate stones and garden
// rocks. One tile of each material is reused throughout the grounds.
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  RepeatWrapping,
  SphereGeometry,
  TorusGeometry,
} from 'three'
import { random, textureCanvas } from './paint.ts'

// Tile the noise itself before filtering. This keeps the broad patches
// continuous where the wash repeats and fine grain quiet at a distance.
function weathered(lime: boolean) {
  const w = 768,
    h = 512
  const rnd = random(lime ? 317 : 271)
  const tile = textureCanvas(w, h, (ctx) => {
    ctx.fillStyle = lime ? '#fefdfa' : '#f5f4f1'
    ctx.fillRect(0, 0, w, h)
    const grain = document.createElement('canvas')
    const g = grain.getContext('2d')!
    for (const size of [4, 8, 16, 32, 64, 128, 256, 512]) {
      const across = size * 1.5
      grain.width = across + 2
      grain.height = size + 2
      const data = g.createImageData(grain.width, grain.height)
      const opacity = (lime ? 11 : 17) * (size === 4 ? 1.5 : size >= 256 ? 1.7 : 1)
      const values = Array.from({ length: size * across }, () => rnd())
      for (let y = 0, k = 0; y <= size + 1; y++)
        for (let x = 0; x <= across + 1; x++) {
          const n = values[(y % size) * across + (x % across)]
          data.data[k++] = n < 0.55 ? 105 : 255
          data.data[k++] = n < 0.55 ? 80 : 255
          data.data[k++] = n < 0.55 ? 65 : 255
          data.data[k++] = opacity * Math.abs(n - 0.55) * 2
        }
      g.putImageData(data, 0, 0)
      ctx.drawImage(grain, 1, 1, across, size, 0, 0, w, h)
    }
    if (lime) {
      const grad = ctx.createLinearGradient(0, 0, 0, h)
      for (const [t, o] of [
        [0, 0.39],
        [0.063, 0.14],
        [0.15, 0.01],
        [0.68, 0],
        [0.87, 0.067],
        [0.9, 0.22],
        [1, 0.48],
      ])
        grad.addColorStop(t, 'rgba(85,60,57,' + o + ')')
      ctx.fillStyle = grad
      ctx.fillRect(0, 0, w, h)
      for (let i = 0; i < 750; i++) {
        const x = rnd() * w
        const height = 16 + rnd() ** 4 * 110
        const fade = ctx.createLinearGradient(0, 0, 0, height)
        fade.addColorStop(0, '#6846470d')
        fade.addColorStop(1, '#68464700')
        ctx.fillStyle = fade
        ctx.fillRect(x, 0, 1 + rnd() * 3, height)
      }
    }
    for (let i = 0; i < (lime ? 6500 : 11000); i++) {
      ctx.fillStyle = rnd() < 0.5 ? '#5a44412c' : '#fffbec58'
      ctx.fillRect(rnd() * w, rnd() * h, 0.6 + rnd() ** 4 * 2, 0.65 + rnd())
    }
  })
  tile.wrapS = tile.wrapT = RepeatWrapping
  return new MeshStandardMaterial({
    map: tile,
    bumpMap: tile,
    bumpScale: lime ? 0.0018 : 0.003,
    roughness: lime ? 0.92 : 0.81,
  })
}

let lime: MeshStandardMaterial | undefined, stone: MeshStandardMaterial | undefined
export function ashlar() {
  return (stone ??= weathered(false))
}
export function whitewash() {
  return (lime ??= weathered(true))
}

// Keep the vertical falloff below the eaves, regardless of wall length.
// Extruded trim retains its depth and existing bevel.
export function finishWall(g: BufferGeometry, height: number) {
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + p.getZ(i)) / 4.62, p.getY(i) / height)
}
const walls = new Map<string, BoxGeometry>()
export function wallTile(length: number, height: number, deep: number, plinth = false) {
  const key = [length, height, deep, plinth].join('/')
  let g = walls.get(key)
  if (g) return g
  g = new BoxGeometry(1, 1, 1)
  const p = g.getAttribute('position'),
    uv = g.getAttribute('uv')
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * length + p.getZ(i) * deep
    uv.setXY(i, u / (plinth ? 1.13 : 4.62), 0.5 + p.getY(i))
  }
  walls.set(key, g)
  return g
}

// Shallow pits and veins follow the surface through the eye of the
// original stone. Use the same two instanced meshes for every clump.
function sculpt(g: BufferGeometry) {
  const p = g.getAttribute('position'),
    n = g.getAttribute('normal')
  const colors = []
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i)
    const fold =
      Math.sin(6 * x + 3 * y + Math.sin(7 * z)) + Math.sin(10 * y - 5 * z) + Math.sin(7 * z + 3 * x)
    const seam = Math.abs(Math.sin(4 * x + 1.8 * y - 5 * z + 0.9 * fold))
    const fine = Math.cos(25 * x - 12 * y) * Math.sin(15 * z + 18 * y)
    const pit = Math.max(0, -fold / 2) ** 2
    const dr = 0.046 * fold + 0.023 * fine + 0.046 * seam - 0.068 * pit
    p.setXYZ(
      i,
      x + 0.16 * y + 0.052 * Math.sin(6 * y) + dr * n.getX(i),
      y + 0.057 * Math.cos(3 * x - 5 * z) + dr * n.getY(i),
      z + 0.083 * Math.cos(5 * x + 3 * y) + dr * n.getZ(i),
    )
    const value = Math.max(
      0.17,
      0.74 + 0.13 * y + 0.093 * fold + 0.07 * fine - 0.24 * pit - 0.1 * (1 - seam) ** 4,
    )
    colors.push(value * 0.97, value * 0.98, value)
  }
  g.setAttribute('color', new Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  return g
}
function quarry() {
  const material = ashlar().clone()
  material.vertexColors = true
  return {
    gem: sculpt(new SphereGeometry(1, 24, 16)),
    eyelet: sculpt(new TorusGeometry(0.72, 0.335, 18, 42)),
    mineral: material,
  }
}
let rocks: ReturnType<typeof quarry> | undefined
export function limestone() {
  return (rocks ??= quarry())
}
