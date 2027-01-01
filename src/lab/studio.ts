// A spectator-only comparison of the whole person and the same moving part.
// No camera or visibility changes here are shared with the private stage.
import {
  Box3,
  BufferGeometry,
  SkinnedMesh,
  type Vector3,
  Color,
  InstancedMesh,
  DirectionalLight,
  DoubleSide,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Quaternion,
  RingGeometry,
  Scene,
  Vector2,
  type WebGLRenderer,
} from 'three'
import { v, type Rig } from '../motion/rig.ts'
import { sign, type Side } from '../physical/schema.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import type { Shapes, Layer } from './scene.ts'
import { handRegions, type Detail, type Region } from './exercises.ts'

const closeup = new Set(['Palms', 'NailBeds', 'Jacket', 'Binding', 'Buttons'])
// Both hands are drawn from one skin in the full view. The close-up
// borrows the same attributes and bones with indices for just one side.
const halves = new WeakMap<BufferGeometry, Map<Side, BufferGeometry>>()
function handSkin(mesh: SkinnedMesh, side: Side) {
  const source = mesh.geometry,
    ix = source.index!
  let parts = halves.get(source)
  if (!parts) halves.set(source, (parts = new Map()))
  if (parts.has(side)) return parts.get(side)!
  const geometry = new BufferGeometry()
  geometry.attributes = { ...source.attributes }
  const indices: number[] = []
  const sleeved = mesh.name !== 'Palms' && mesh.name !== 'NailBeds'
  for (let i = 0; i < ix.count; i += 3) {
    const first = ix.getX(i)
    const bone = mesh.skeleton.bones[source.attributes.skinIndex.getX(first)]
    if (!bone.name.endsWith('_' + side)) continue
    if (sleeved && !bone.name.includes('Forearm_')) continue
    indices.push(first, ix.getX(i + 1), ix.getX(i + 2))
  }
  geometry.setIndex(indices)
  parts.set(side, geometry)
  return geometry
}
export class Studio {
  region: Region = 'Wrist'
  side: Side = 'L'
  angle: Detail = 'Front'
  private scene = new Scene()
  private inset = new PerspectiveCamera(29, 1, 0.002, 30)
  private floor: Mesh[] = []
  private ink = new Color(0x192e34)
  private teal = new Color(0x223d42)
  constructor() {
    const key = new DirectionalLight(0xffefde, 2.15),
      rim = new DirectionalLight(0xc3e2ff, 1.52)
    key.position.set(-3, 4, 4)
    rim.position.set(3, 1, -4)
    this.scene.add(new HemisphereLight(0xf1f5ff, 0xe7cebf, 1.46), key, rim)
    for (const radius of [0.41, 0.437]) {
      const line = new Mesh(
        new RingGeometry(radius, radius + 0.0024, 80),
        new MeshBasicMaterial({
          side: DoubleSide,
          color: 0x70938d,
          transparent: true,
          opacity: radius === 0.41 ? 0.72 : 0.31,
        }),
      )
      line.rotation.x = -Math.PI / 2
      line.position.y = 0.001
      this.scene.add(line)
      this.floor.push(line)
    }
  }
  // Preserve the orbit, zoom and pan while fitting the unpinned body. Use
  // the live link bounds, including raised hands and a person on the ground.
  private whole = new PerspectiveCamera()
  private anchor = v()
  private distance = 0
  start(camera: PerspectiveCamera, anchor: Vector3) {
    this.anchor.copy(anchor)
    this.distance = camera.position.distanceTo(anchor)
  }
  private frame(camera: PerspectiveCamera, aspect: number, w: PhysicalWorld, actor: number) {
    const whole = this.whole.copy(camera, false),
      scale = w.rigs[actor].scale
    const key = 'p' + actor + '_',
      q = camera.quaternion.clone().invert()
    const bounds = new Box3(),
      p = v(),
      corner = v()
    const add = (r: number) => {
      p.sub(this.anchor).applyQuaternion(q)
      bounds.expandByPoint(corner.copy(p).addScalar(r))
      bounds.expandByPoint(corner.copy(p).addScalar(-r))
    }
    const { geom_bodyid: id, geom_rbound: r } = w.model,
      positions = w.data.geom_xpos
    for (let i = 0; i < w.model.ngeom; i++) {
      if (!w.names[id[i]].startsWith(key)) continue
      p.fromArray(positions, i * 3)
      add(r[i])
    }
    // The hairstyle is visible above the skull but has no physical mass.
    p.set(0, 0.257 * scale, 0)
      .applyQuaternion(new Quaternion(...w.orientation(key + 'Head')))
      .add(v(...w.at(key + 'Head')))
    add(0.034 * scale)
    const span = bounds.getSize(v()),
      shift = bounds.getCenter(v())
    const fill = aspect < 0.52 ? 0.7 : 0.81
    const half = Math.max(span.y / fill, span.x / (0.89 * aspect)) / 2
    const fit = half / Math.tan((camera.fov * Math.PI) / 360) + 0.13 * span.z
    shift.z += fit - this.distance
    whole.position.add(shift.applyQuaternion(camera.quaternion))
    whole.aspect = aspect
    whole.updateProjectionMatrix()
    return whole
  }
  private detail(w: PhysicalWorld, actor: number) {
    const cam = this.inset,
      { region, side, angle } = this,
      s = sign(side)
    const key = 'p' + actor + '_',
      scale = w.rigs[actor].scale
    const point = (n: string) => v(...w.at(key + n))
    const at = (n: string) => point(n + '_' + side)
    const orientation = (name: string) => new Quaternion(...w.orientation(key + name))
    const reverse = angle === 'Reverse',
      edge = angle === 'Side'
    const frame = new Quaternion().setFromAxisAngle(v(0, 1), w.fixture.people[actor].yaw ?? 0)
    let centre = point('Chest'),
      distance = 1.83
    let offset = v(edge ? s : reverse ? -0.18 : 0.15, 0.1, edge ? 0.16 : reverse ? -1 : 1)
    cam.up.set(0, 1, 0)
    if (handRegions.includes(region)) {
      const wrist = region === 'Wrist' && edge
      const basis = orientation((wrist ? 'Forearm' : 'Hand') + '_' + side)
      const thumb = at('ThumbTip')
      centre = at('Hand').lerp(at('MiddleTip'), 0.47).lerp(thumb, 0.09)
      const front =
        region === 'Wrist' || region === 'Palm'
          ? v(-s, -0.12, 0.29)
          : region === 'Thumb' || region === 'Index'
            ? v(-0.25 * s, -0.12, 1)
            : region === 'Little' || region === 'Ring'
              ? v(-0.88 * s, -0.25, -1)
              : v(-0.67 * s, -0.22, 1)
      offset = (
        edge ? v(0.11 * s, -0.15, -1) : reverse ? v(s, -0.09, -0.12) : front
      ).applyQuaternion(basis)
      cam.up.set(0, -1, 0).applyQuaternion(basis)
      distance = edge ? 0.585 : 0.515
      frame.identity()
    } else if (region === 'Eyes' || region === 'Neck') {
      centre = point('Head').add(v(0, 0.045 * scale, 0))
      distance = region === 'Eyes' ? 0.6 : 1.06
    } else if (region === 'Foot' || region === 'Ankle') {
      centre = at('Foot').lerp(at('Second'), 0.44)
      if (edge) offset.set(s, 0.22, 0.08)
      else if (reverse) offset.set(0.6 * s, 0.45, -1)
      else if (region === 'Foot') offset.set(0.92 * s, 0.5, 0.21)
      else offset.set(-0.85 * s, 0.36, 0.95)
      distance = 0.88
    } else if (region === 'Knee') {
      centre = at('Shin').lerp(at('Foot'), 0.08)
      distance = 2.39
    } else if (region === 'Hip') {
      centre = point('Hips')
      distance = 1.37
    } else if (region === 'Shoulder') {
      centre = at('UpperArm').lerp(point('Neck'), 0.37)
      distance = 1.16
    } else if (region === 'Arm') {
      centre = at('Forearm').lerp(at('Hand'), 0.28)
      distance = 1.86
    }
    const fit = Math.max(1, 0.74 / cam.aspect)
    cam.position
      .copy(centre)
      .addScaledVector(offset.applyQuaternion(frame).normalize(), distance * scale * fit)
    cam.lookAt(centre)
    cam.updateProjectionMatrix()
  }

  draw(
    renderer: WebGLRenderer,
    camera: PerspectiveCamera,
    rig: Rig,
    w: PhysicalWorld,
    actor: number,
    layer: Layer,
    shapes: Shapes,
  ) {
    const { scene, inset } = this
    const { x: width, y: height } = renderer.getSize(new Vector2())
    if (width < 2 || height < 2) return
    const split = Math.floor(width * 0.46)
    const home = rig.group.parent!,
      shade = rig.group.children[1]
    const changed = new Map<SkinnedMesh, BufferGeometry>()
    const hidden: Mesh[] = []
    scene.add(rig.group)
    shapes.draw(w, layer, scene)
    scene.add(shapes.group)
    const isolate = handRegions.includes(this.region)
    try {
      // A camera change never advances the simulation. Share the exact
      // solved matrices between both renders of this frame.
      rig.group.visible = layer !== 'solids'
      for (const circle of this.floor) {
        circle.position.x = w.fixture.people[actor].x
        circle.position.z = w.fixture.people[actor].z
        circle.visible = true
      }
      for (const o of shapes.group.children)
        if (
          o instanceof Mesh &&
          !(o instanceof InstancedMesh) &&
          !o.name.startsWith('p' + actor + '_')
        )
          o.visible = false
      renderer.setScissorTest(true)
      renderer.setViewport(0, 0, split, height)
      renderer.setScissor(0, 0, split, height)
      scene.background = this.ink
      renderer.render(scene, this.frame(camera, split / height, w, actor))
      renderer.setViewport(split, 0, width - split, height)
      renderer.setScissor(split, 0, width - split, height)
      inset.aspect = (width - split) / height
      scene.background = this.teal
      this.detail(w, actor)
      for (const circle of this.floor) circle.visible = false
      if (shade) shade.visible = false
      if (isolate) {
        rig.group.traverse((o) => {
          if (o instanceof SkinnedMesh && closeup.has(o.name)) {
            changed.set(o, o.geometry)
            o.geometry = handSkin(o, this.side)
          } else if (o instanceof Mesh && o.visible) {
            hidden.push(o)
            o.visible = false
          }
        })
        for (const o of shapes.group.children)
          if (o instanceof Mesh && !(o instanceof InstancedMesh))
            o.visible =
              o.visible &&
              /_(Hand|Thumb|Index|Middle|Ring|Little|Forearm)/.test(o.name) &&
              o.name.includes('_' + this.side + '_')
      }
      renderer.render(scene, inset)
    } finally {
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, width, height)
      renderer.setScissor(0, 0, width, height)
      for (const [mesh, geometry] of changed) mesh.geometry = geometry
      rig.group.visible = true
      if (shade) shade.visible = true
      for (const part of hidden) part.visible = true
      home.add(rig.group, shapes.group)
    }
  }
}
