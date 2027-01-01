import {
  BoxGeometry,
  Color,
  ConeGeometry,
  DirectionalLight,
  GridHelper,
  HemisphereLight,
  Scene,
  CapsuleGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type Object3D,
} from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Stage } from '../art/stage.ts'
import { Batch, solid, gilt, inks, timber } from '../art/paint.ts'
import { panel, portable } from '../art/props.ts'
import { v, rotation } from '../motion/rig.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import { xyz, type Part } from '../physical/schema.ts'
import { Eyes } from '../perception/eyes.ts'
import { Water } from './water.ts'
import { linkName } from '../physical/cord.ts'
import { alignmentError, pose } from './pose.ts'
import type { Panel } from '../world/types.ts'

const fabrics = [0xffffff, 0x95dbdd, 0xffb78a, 0xafa4ed, 0x9edaa0]
const ball = new SphereGeometry(1, 36, 24)
const seam = new TorusGeometry(0.991, 0.022, 8, 64)
function part(p: Part, shadow: boolean) {
  if (p.finish) {
    const [width, height, depth] = p.size
    const painted = portable(
      {
        finish: p.finish,
        width,
        height,
        depth,
        color: p.color ?? inks.red,
        id: '',
        label: '',
        grip: width,
        kg: p.kg ?? 1,
        location: { at: { x: 0, y: 0, z: 0 } },
      },
      true,
    )
    painted.position.y = -height / 2
    painted.traverse((mesh) => {
      if (mesh instanceof Mesh) {
        mesh.castShadow = shadow
        mesh.receiveShadow = shadow
      }
    })
    const group = new Group()
    group.add(painted)
    return group
  }
  const batch = new Batch('Physical load')
  function shape(p: Part, x: number, y: number, z: number) {
    const [w, h, d] = p.size,
      color = p.color ?? (p.shape ? 0x34897b : 0xac4a36)
    const border = Math.min(0.004, h * 0.075)
    if (p.shape === 'sphere') {
      const r = w / 2
      batch.add(ball, solid, color, x, y, z, r, r, r)
      // Crossed inlay makes the body's actual rotation legible.
      batch.add(seam, gilt, inks.gold, x, y, z, r, r, r, Math.PI / 2)
      batch.add(seam, gilt, inks.gold, x, y, z, r, r, r, 0, 0, Math.PI / 2)
    } else if (p.shape === 'cylinder') {
      batch.cyl(x, y, z, w / 2, h, color, solid)
      for (const k of [-1, 1])
        batch.cyl(x, y + k * (h * 0.5 - border), z, w / 2 + 0.00035, border, inks.gold, gilt)
      batch.cyl(x, y + h / 2, z, w * 0.37, 0.0006, 0x235050, solid)
      batch.cyl(x, y + h / 2 + 0.00035, z, w * 0.32, 0.0004, color, solid)
    } else {
      batch.box(x, y, z, w, h, d, color, timber)
      for (const k of [-1, 1])
        batch.box(x, y + k * (h * 0.5 - border), z, w + 0.0004, border, d + 0.0004, inks.gold, gilt)
      for (const k of [-1, 1]) {
        batch.box(x + w * 0.42 * k, y + h / 2, z, border, 0.0006, d * 0.84, inks.gold, gilt)
        batch.box(x, y + h / 2, z + d * 0.42 * k, w * 0.84, 0.0006, border, inks.gold, gilt)
      }
    }
  }
  shape(p, 0, 0, 0)
  for (const q of p.pieces ?? []) shape(q, ...q.at)
  return batch.finish(shadow, shadow)
}
// The four boundary solids already come from world/solids. Give their
// inward faces the same measured extents as the walls of the small room.
function walls(w: PhysicalWorld) {
  const f = w.spec.room.floor
  if (!f) return []
  const { left, right, far, near } = f,
    panels: Panel[] = []
  for (const s of [-1, 1])
    for (let j = 0; j < 6; j++) {
      const u = (j + 0.5) / 6
      const common = {
        height: 4,
        y: 0,
        loss: 28,
        finish: (j === 1 || j === 4 ? 'silk' : 'lattice') as Panel['finish'],
      }
      panels.push({
        ...common,
        x: left + u * (right - left),
        z: s === 1 ? near + 0.1 : far - 0.1,
        width: (right - left) / 6,
        depth: 0.2,
      })
      panels.push({
        ...common,
        z: far + u * (near - far),
        x: s === 1 ? right + 0.1 : left - 0.1,
        depth: (near - far) / 6,
        width: 0.2,
      })
    }
  return panels
}
type Attachment = { prop: Group; name: string; offset?: Vector3 }
export class BodySet {
  readonly stage: Stage
  private parts: Attachment[] = []
  private water?: Water
  private strands: Mesh<CapsuleGeometry, MeshStandardMaterial>[] = []
  private spectator: boolean
  constructor(stage: Stage, spectator = false) {
    this.stage = stage
    this.spectator = spectator
  }
  arrange(w: PhysicalWorld) {
    const { stage, spectator } = this
    const people = w.fixture.people.map((p, i) => ({
      id: 'p' + i,
      fabric: p.fabric ?? fabrics[i % fabrics.length],
    }))
    stage.arrange({ ...w.spec.room, people, panels: [...w.spec.room.panels, ...walls(w)] })
    this.parts = []
    this.water?.dispose()
    this.water = w.fixture.fluid ? new Water(w.fixture.fluid, spectator) : undefined
    if (this.water) stage.furniture.add(this.water.group)
    for (const { geometry, material } of this.strands) {
      geometry.dispose()
      material.dispose()
    }
    this.strands = []
    w.fixture.objects?.forEach((p, i) =>
      this.parts.push({ name: 'loose' + i, prop: part(p, spectator) }),
    )
    w.fixture.lids?.forEach(({ part: p }, i) =>
      this.parts.push({
        name: 'lid' + i,
        prop: part(p, spectator),
        offset: v(0, 0, -p.size[2] / 2),
      }),
    )
    w.fixture.cords?.forEach((c, i) => {
      const span = c.length / c.links
      const link = new CapsuleGeometry(c.radius, span, 5, 16)
        .rotateZ(-Math.PI / 2)
        .translate(span / 2, 0, 0)
      const material = new MeshStandardMaterial({ color: c.color ?? 0x9d3524, roughness: 0.71 })
      for (let j = 0; j < c.links; j++) {
        const prop = new Group()
        const mesh = new Mesh(link, material)
        if (!j) this.strands.push(mesh)
        mesh.castShadow = mesh.receiveShadow = spectator
        prop.add(mesh)
        this.parts.push({ name: linkName(i, j), prop })
      }
    })
    w.spec.leaves.forEach(({ part: p, solid }, i) => {
      if (solid) {
        this.parts.push({ name: 'leaf' + i, prop: part(p, spectator) })
        return
      }
      const [width, height, depth] = p.size
      const prop = panel(
        { x: 0, y: 0, z: 0, width, height, depth, finish: 'lattice', loss: p.loss ?? 30 },
        true,
      )
      const frame = new Group()
      frame.add(prop)
      prop.position.y = -height / 2
      this.parts.push({ name: 'leaf' + i, prop: frame })
    })
    for (const a of this.parts) stage.furniture.add(a.prop)
  }
  pose(w: PhysicalWorld) {
    this.water?.update(w)
    this.stage.figures((id, rig) => {
      pose(rig, w, Number(id.slice(1)))
    })
    for (const { name, prop, offset } of this.parts) {
      prop.quaternion.fromArray(w.orientation(name))
      prop.position.fromArray(w.at(name))
      if (offset) prop.position.add(offset.clone().applyQuaternion(prop.quaternion))
    }
  }
  errors(w: PhysicalWorld) {
    return w.rigs.map((_, i) => alignmentError(this.stage.rigs.get('p' + i)!, w, i))
  }
}
export class PrivateEyes {
  readonly eyes: Eyes
  readonly set: BodySet
  exposures = 0
  ms = 0
  constructor(model: Object3D, width = 448, height = 280) {
    this.eyes = new Eyes(model, width, height)
    this.set = new BodySet(this.eyes.stage)
  }
  arrange(w: PhysicalWorld) {
    this.set.arrange(w)
    const { projections, renderer } = this.eyes
    projections.clear()
    renderer.shadowMap.needsUpdate = true
  }
  capture = (w: PhysicalWorld, i: number) => {
    const start = performance.now()
    const { camera } = this.eyes
    this.set.pose(w)
    camera.position.fromArray(xyz(w.data.site_xpos, w.rigs[i].eye))
    const pivot = w.fixture.people[i].eyes || w.fixture.people[i].anatomy ? '_Eyes' : '_Head'
    camera.quaternion.fromArray(w.orientation('p' + i + pivot)).multiply(rotation(0, Math.PI))
    camera.updateMatrixWorld()
    const { png, width, height } = this.eyes.capture('p' + i, w.tick, w.tick, 1, false)
    this.exposures++
    this.ms += performance.now() - start
    return { png, width, height }
  }
}
export type Layer = 'silk' | 'overlay' | 'solids'
const sphere = new SphereGeometry(1, 10, 7)
const contactInk = new MeshBasicMaterial({ color: 0xff4621, depthTest: false, depthWrite: false })
const amber = new MeshBasicMaterial({ color: 0xffba34, depthTest: false, depthWrite: false })
export class Shapes {
  readonly group = new Group()
  readonly scene = new Scene()
  private markers = new InstancedMesh(sphere, contactInk, 256)
  private arrows = new InstancedMesh(
    mergeGeometries([
      new CylinderGeometry(0.31, 0.31, 0.65, 8).translate(0, 0.325, 0),
      new ConeGeometry(1, 0.35, 10).translate(0, 0.825, 0),
    ]),
    contactInk,
    512,
  )
  private ended = new InstancedMesh(sphere, amber, 128)
  private meshes: { g: number; mesh: Mesh; fixed: boolean; ink: Material }[] = []
  private wire = new MeshBasicMaterial({
    wireframe: true,
    transparent: true,
    opacity: 0.32,
    depthTest: false,
    depthWrite: false,
    color: 0x1aebee,
  })
  private skin = [0x166d78, 0x9e3430, 0x987438].map((color) => new MeshStandardMaterial({ color }))
  private active = new MeshStandardMaterial({ color: 0xd4953e })
  private panel = new MeshStandardMaterial({
    color: 0x9eaaa7,
    transparent: true,
    opacity: 0.26,
    depthWrite: false,
  })
  private ground = new MeshStandardMaterial({ color: 0xd3d6cc })
  private desk = new MeshStandardMaterial({ color: 0x647774 })
  constructor() {
    this.scene.background = new Color(0xecece4)
    const grid = new GridHelper(40, 160, 0x7e938b, 0xa9b7af)
    grid.position.y = 0.0004
    const sun = new DirectionalLight(0xfff2d6, 2.1)
    sun.position.set(-3, 7, 4)
    this.scene.add(grid, sun, new HemisphereLight(0xf7fbff, 0xffebd5, 1.9))
    for (const marks of [this.markers, this.ended, this.arrows]) {
      marks.renderOrder = 5
      marks.frustumCulled = false
    }
  }
  arrange(w: PhysicalWorld) {
    for (const { mesh } of this.meshes) mesh.geometry.dispose()
    this.meshes = []
    this.group.clear()
    this.group.add(this.markers, this.ended, this.arrows)
    const m = w.model
    for (let g = 0; g < m.ngeom; g++) {
      const id = m.geom_bodyid[g]
      const fixed = m.body_weldid[id] === 0
      const person = w.names[id].match(/^p(\d+)_/)
      const [x, y, z] = xyz(m.geom_size, g)
      const shape = m.geom_type[g]
      const geometry =
        shape === 2
          ? new SphereGeometry(x, 20, 12)
          : shape === 3
            ? new CapsuleGeometry(x, 2 * y, 4, 10).rotateX(Math.PI / 2)
            : shape === 5
              ? new CylinderGeometry(x, x, 2 * y, 24).rotateX(Math.PI / 2)
              : new BoxGeometry(2 * x, 2 * y, 2 * z, 1, 2, 1)
      const ink = person
        ? this.skin[+person[1] % this.skin.length]
        : !fixed
          ? this.active
          : g === 0
            ? this.ground
            : y > 0.6 || Math.max(x, z) > 2
              ? this.panel
              : this.desk
      const mesh = new Mesh(geometry, ink)
      mesh.name = w.geomNames[g] || w.names[id]
      mesh.renderOrder = 2
      this.group.add(mesh)
      this.meshes.push({ mesh, g, fixed, ink })
    }
  }
  draw(w: PhysicalWorld, layer: Layer, stage: Scene) {
    const host = layer === 'solids' ? this.scene : stage
    if (this.group.parent !== host) host.add(this.group)
    this.group.visible = layer !== 'silk'
    if (!this.group.visible) return
    const mat = new Matrix4(),
      q = new Quaternion()
    const a = w.data.geom_xmat
    for (const { mesh, g, fixed, ink } of this.meshes) {
      mesh.visible = layer === 'solids' || !fixed
      if (!mesh.visible) continue
      mesh.material = layer === 'overlay' ? this.wire : ink
      mesh.position.fromArray(w.data.geom_xpos, g * 3)
      const k = g * 9
      mat.set(
        a[k],
        a[k + 1],
        a[k + 2],
        0,
        a[k + 3],
        a[k + 4],
        a[k + 5],
        0,
        a[k + 6],
        a[k + 7],
        a[k + 8],
        0,
        0,
        0,
        0,
        1,
      )
      mesh.quaternion.setFromRotationMatrix(mat)
    }
    const n = Math.min(w.contacts.length, this.markers.instanceMatrix.count)
    this.markers.count = n
    let arrows = 0
    const axis = v(0, 1, 0),
      dir = v(),
      scale = v(),
      at = v()
    for (let i = 0; i < n; i++) {
      const c = w.contacts[i],
        size = Math.min(0.018, 0.003 + 0.00065 * Math.sqrt(c.force))
      at.fromArray(c.point)
      this.markers.setMatrixAt(i, mat.compose(at, q.identity(), scale.setScalar(size)))
      if (layer === 'solids' && c.force > 1) {
        const length = Math.min(0.15, 0.012 + 0.0075 * Math.sqrt(dir.fromArray(c.vector).length()))
        dir.normalize()
        scale.set(size, length, size)
        for (let j = 0; j < 2; j++) {
          this.arrows.setMatrixAt(arrows++, mat.compose(at, q.setFromUnitVectors(axis, dir), scale))
          dir.negate()
        }
      }
    }
    this.arrows.count = arrows
    let ended = 0
    for (const hit of w.impacts) {
      if (hit.last === w.substeps - 1 || hit.peak < 1 || ended >= this.ended.instanceMatrix.count)
        continue
      this.ended.setMatrixAt(
        ended++,
        mat.compose(at.fromArray(hit.point), q.identity(), scale.setScalar(0.009)),
      )
    }
    this.ended.count = ended
    for (const marks of [this.markers, this.ended, this.arrows])
      marks.instanceMatrix.needsUpdate = true
  }
}
