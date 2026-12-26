import {
  BoxGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  Shape,
} from 'three'
import { hall } from '../core/plan.ts'
import { Batch, solid, inks } from './paint.ts'
import { doorWall } from './gallery.ts'
import { ashlar, whitewash, wallTile, finishWall } from './masonry.ts'

const barrel = new CylinderGeometry(1, 1, 1, 8).rotateX(Math.PI / 2)

function eaves(b: Batch, width: number, y: number, depth: number) {
  const count = Math.ceil(width / 0.177)
  b.box(0, y, 0, width, 0.12, depth, 0x474150, solid)
  b.box(0, y + 0.13, 0, width, 0.155, depth * 0.54, 0x62585e, solid)
  b.box(0, y + 0.225, 0, width, 0.058, 0.167, 0x888088, solid)
  for (let i = 0; i < count; i++) {
    const x = width * ((i + 0.5) / count - 0.5)
    for (const s of [-1, 1]) {
      const c = i % 3 === 0 ? 0x747380 : i % 3 === 1 ? 0x666574 : 0x85828d
      b.add(
        barrel,
        solid,
        c,
        x,
        y + 0.129,
        s * depth * 0.28,
        0.069,
        0.072,
        depth * 0.64,
        0,
        0,
        s * 0.394,
      )
    }
  }
}
function plaster(length: number, height: number, detailed: boolean, deep = 0.29) {
  const b = new Batch('Limewashed courtyard wall')
  if (detailed) {
    b.add(
      wallTile(length, height, deep),
      whitewash(),
      0xfff6e6,
      0,
      height / 2,
      0,
      length,
      height,
      deep,
    )
    b.add(
      wallTile(length, 0.276, deep + 0.07, true),
      ashlar(),
      0xc5bebb,
      0,
      0.138,
      0,
      length,
      0.276,
      deep + 0.07,
    )
  } else {
    b.box(0, height / 2, 0, length, height, deep, 0xf0e2ce, solid)
    b.box(0, 0.138, 0, length, 0.276, deep + 0.07, 0xa9a1a0, solid)
  }
  b.box(0, 0.292, 0, length, 0.038, deep + 0.112, 0x958a83, solid)
  b.box(0, height - 0.055, 0, length, 0.131, deep + 0.057, 0xb5aba7, solid)
  eaves(b, length, height + 0.023, 0.68)
  return b.finish()
}

export function moonGate(detailed = false) {
  const {
    arch: { x, z, center: cy, radius: r },
  } = hall
  const alpha = Math.asin(cy / r),
    arc = Math.PI + alpha * 2,
    half = Math.sqrt(r * r - cy * cy)
  const shape = new Shape()
  shape.moveTo(-8.1, 0)
  shape.lineTo(-8.1, 3.04)
  shape.lineTo(4.86, 3.04)
  shape.lineTo(4.86, 0)
  shape.lineTo(half, 0)
  shape.absarc(0, cy, r, -alpha, Math.PI + alpha, false)
  shape.closePath()
  const g = new ExtrudeGeometry(shape, {
    steps: 1,
    depth: 0.292,
    curveSegments: 48,
    bevelSegments: 1,
    bevelThickness: 0.008,
    bevelSize: 0.008,
  })
  const finish = detailed
    ? whitewash().clone()
    : new MeshStandardMaterial({ color: 0xd3c0b1, roughness: 0.94 })
  if (detailed) {
    finishWall(g, 3.04)
    finish.color.setHex(0xeddac9)
  }
  const masonry = detailed ? ashlar() : solid
  const mesh = new Mesh(g, finish)
  mesh.position.z = -0.146
  mesh.castShadow = mesh.receiveShadow = true
  const b = new Batch('Moon gate')
  // A ring of radial stone voussoirs wraps the edge of the opening.
  const count = 39,
    step = arc / count
  const segments = new BoxGeometry(1, 1, 1)
  for (let i = 0; i < count; i++) {
    const a = -alpha + (i + 0.5) * step
    const p = r + 0.08
    b.add(
      segments,
      masonry,
      (detailed
        ? [0xb2aaa8, 0xbcb0ae, 0xb0a5a5, 0xbfb6ad]
        : [0x958d8b, 0x9d9290, 0x938888, 0xa29990])[i % 4],
      p * Math.cos(a),
      cy + p * Math.sin(a),
      0,
      0.171,
      step * p * 0.999,
      0.422,
      0,
      a,
    )
    for (const f of [-1, 1])
      b.box(
        (r + 0.164) * Math.cos(a),
        cy + (r + 0.164) * Math.sin(a),
        0.177 * f,
        0.029,
        step * (r + 0.17) * 1.02,
        0.058,
        0xb3aaa3,
        solid,
        0,
        a,
      )
  }
  for (const s of [-1, 1]) {
    const w = (s === -1 ? 8.1 : 4.86) - 1.234
    b.box(s * (1.234 + w * 0.5), 0.104, 0, w, 0.208, 0.375, 0xa79a91, solid)
    b.box(s * (1.234 + w * 0.5), 0.219, 0, w, 0.029, 0.409, 0x97887f, solid)
    b.box(s * 1.051, 0.074, 0, 0.418, 0.148, 0.53, inks.stone, solid)
    b.shadow(s * 2, 0.02, 2.82, 1.5, 0.33)
  }
  b.box(-1.62, 2.99, 0, 13.05, 0.08, 0.35, 0xc0b2a7, solid)
  // Offset the cap so the opening need not be centred in the full wall.
  const cap = new Batch('Blue tile wall cap')
  eaves(cap, 13, 3.081, 0.76)
  const cover = cap.finish()
  cover.position.x = -1.62
  const gate = b.finish()
  gate.add(mesh, cover)
  gate.position.set(x, 0, z)
  return gate
}

export function border(detailed = false) {
  function side(f: number) {
    const wall = plaster(22, 2.92, detailed)
    wall.position.set(f * 6.4, 0, -4.2)
    wall.rotation.y = Math.PI / 2
    return wall
  }
  const back = plaster(13, 3.37, detailed)
  back.position.set(0, 0, 6.58)
  back.name = 'Courtyard rear wall'
  const hall = new Group()
  const end = doorWall(14, 5)
  end.position.set(0, 0, -14.79)
  hall.add(end)
  const roof = new Batch('Rear pavilion')
  roof.box(0, 3.264, -0.182, 14, 0.336, 1.5, inks.red)
  eaves(roof, 14.07, 3.499, 2.1)
  roof.box(0, 3.841, -0.94, 14, 0.124, 1.83, 0x504959, solid, 0, 0, 0.32)
  const ceiling = roof.finish()
  ceiling.position.z = -14.55
  hall.add(ceiling)
  return { left: side(-1), right: side(1), hall, back }
}
