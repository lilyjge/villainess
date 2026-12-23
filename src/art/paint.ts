import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
} from 'three'
import type { ColorRepresentation, Material } from 'three'
import fittings from '../../references/palace/07-screen-doors-and-railing.png?url'

export type Tint = ColorRepresentation
export const inks = {
  red: 0x933a2c,
  dark: 0x552222,
  post: 0x983723,
  light: 0xb0563b,
  black: 0x461e1c,
  bronze: 0x946042,
  gold: 0xf0b55b,
  paper: 0xf5d8a8,
  stone: 0xb5a49a,
  tile: 0x565360,
}
export function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}
export function textureCanvas(w: number, h: number, paint: (c: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  paint(c.getContext('2d')!)
  const map = new CanvasTexture(c)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return map
}

// All the architecture uses a small tile of painted grain, one shared image for
// the art on the panels, and instance colours. No textures per bay or per room.
function grain() {
  const r = random(15)
  const map = textureCanvas(256, 512, (c) => {
    c.fillStyle = '#f3efef'
    c.fillRect(0, 0, 256, 512)
    for (let i = 0; i < 2300; i++) {
      c.fillStyle = r() > 0.5 ? '#943e210c' : '#ffffff6e'
      c.fillRect(r() * 256, r() * 512, 1 + r() * 1.5, 10 + r() * 155)
    }
    for (let i = 0; i < 900; i++) {
      c.fillStyle = r() > 0.38 ? '#351b131a' : '#fff8da91'
      c.fillRect(r() * 256, r() * 512, r() * 2, 1 + r() * 4)
    }
  })
  map.wrapS = map.wrapT = RepeatWrapping
  return map
}

export const solid = new MeshStandardMaterial({ roughness: 0.82 })
export const timber = new MeshStandardMaterial({ map: grain(), roughness: 0.56, metalness: 0.04 })
export const gilt = new MeshStandardMaterial({ metalness: 0.32, roughness: 0.4 })
export const painting = new MeshStandardMaterial({
  roughness: 0.9,
  polygonOffset: true,
  polygonOffsetFactor: -1,
  polygonOffsetUnits: -3,
})
export const artworkReady = new Promise<void>((resolve, reject) => {
  painting.map = new TextureLoader().load(fittings, () => resolve(), undefined, reject)
  painting.map.colorSpace = SRGBColorSpace
  painting.map.anisotropy = 6
})

const shadeMap = textureCanvas(128, 128, (c) => {
  const g = c.createRadialGradient(64, 64, 1, 64, 64, 64)
  g.addColorStop(0, 'rgba(255,255,255,1)')
  g.addColorStop(0.45, 'rgba(255,255,255,.62)')
  g.addColorStop(1, 'rgba(255,255,255,0)')
  c.fillStyle = g
  c.fillRect(0, 0, 128, 128)
})
const shadeGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
export function shade(w: number, h: number, opacity = 0.36) {
  const m = new Mesh(
    shadeGeo,
    new MeshBasicMaterial({
      map: shadeMap,
      color: 0x44202a,
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  )
  m.scale.set(w, 1, h)
  m.position.y = 0.004
  return m
}
const cube = new BoxGeometry(1, 1, 1)
const drum = new CylinderGeometry(1, 1, 1, 18)
const slender = new CylinderGeometry(1, 1, 1, 7)
const sphere = new SphereGeometry(1, 10, 8)
const up = new Vector3(0, 1, 0)
type Instance = { matrix: Matrix4; color: Color }
const scratch = new Object3D()
export class Batch {
  group = new Group()
  private sets = new Map<Material, Map<BufferGeometry, Instance[]>>()
  constructor(name: string) {
    this.group.name = name
  }
  add(
    geo: BufferGeometry,
    mat: Material,
    color: Tint,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    rot: number | Quaternion = 0,
    rz = 0,
    rx = 0,
  ) {
    scratch.position.set(x, y, z)
    scratch.scale.set(sx, sy, sz)
    if (typeof rot === 'number') scratch.rotation.set(rx, rot, rz, 'YXZ')
    else scratch.quaternion.copy(rot)
    scratch.updateMatrix()
    let bucket = this.sets.get(mat)
    if (!bucket) {
      bucket = new Map()
      this.sets.set(mat, bucket)
    }
    let list = bucket.get(geo)
    if (!list) {
      list = []
      bucket.set(geo, list)
    }
    list.push({ matrix: scratch.matrix.clone(), color: new Color(color) })
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: Tint,
    mat: Material = timber,
    ry = 0,
    rz = 0,
    rx = 0,
  ) {
    this.add(cube, mat, color, x, y, z, w, h, d, ry, rz, rx)
  }
  cyl(x: number, y: number, z: number, r: number, h: number, color: Tint, mat: Material = timber) {
    this.add(drum, mat, color, x, y, z, r, h, r)
  }
  oval(
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    color: Tint,
    mat: Material = solid,
    rz = 0,
    ry = 0,
  ) {
    this.add(sphere, mat, color, x, y, z, sx, sy, sz, ry, rz)
  }
  stem(a: Vector3, b: Vector3, radius: number, color: Tint, mat: Material = timber) {
    const v = b.clone().sub(a)
    const l = v.length()
    const q = new Quaternion().setFromUnitVectors(up, v.normalize())
    this.add(
      slender,
      mat,
      color,
      (a.x + b.x) * 0.5,
      (a.y + b.y) * 0.5,
      (a.z + b.z) * 0.5,
      radius,
      l,
      radius,
      q,
    )
  }
  shadow(x: number, z: number, w: number, d: number, strength = 0.32) {
    const m = shade(w, d, strength)
    m.position.x = x
    m.position.z = z
    this.group.add(m)
  }
  finish(cast = true, receive = true) {
    for (const [m, sets] of this.sets)
      for (const [g, s] of sets) {
        const mesh = new InstancedMesh(g, m, s.length)
        s.forEach(({ matrix, color }, i) => {
          mesh.setMatrixAt(i, matrix)
          mesh.setColorAt(i, color)
        })
        mesh.castShadow = cast && m !== painting
        mesh.receiveShadow = receive
        mesh.name = this.group.name
        mesh.computeBoundingSphere()
        this.group.add(mesh)
      }
    this.sets.clear()
    return this.group
  }
}

// Texture coordinates point at the painted silk or inset decorative panel of sheet 07.
// Only the surface artwork is sampled. Its oak frame and feet have physical depth.
export function silkPanel(corners: number[]) {
  const g = new PlaneGeometry(1, 1)
  const uv = g.getAttribute('uv')
  for (let i = 0; i < 4; i++) uv.setXY(i, corners[i * 2] / 1672, 1 - corners[i * 2 + 1] / 941)
  return g
}
