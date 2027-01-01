import {
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  WebGLRenderer,
  type Object3D,
} from 'three'
import { anatomyStudy } from '../content/anatomy.ts'
import { Studio } from './studio.ts'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { Stage } from '../art/stage.ts'
import { v } from '../motion/rig.ts'
import { hz } from '../physical/schema.ts'
import type { Study } from '../content/physical.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import { BodySet, Shapes, type Layer } from './scene.ts'
export type Angle =
  'Studio' | 'Scene' | 'Hands' | 'Work area' | 'Portrait' | 'Follow' | 'Overhead' | 'Courtyard'
export class Lens {
  readonly renderer: WebGLRenderer
  readonly camera = new PerspectiveCamera(36, 1, 0.025, 80)
  readonly controls: OrbitControls
  readonly set: BodySet
  readonly shapes = new Shapes()
  angle: Angle = 'Scene'
  readonly studio = new Studio()
  layer: Layer = 'silk'
  actor = 0
  private focus = v()
  private shot?: Study['camera']
  constructor(canvas: HTMLCanvasElement, model: Object3D) {
    const renderer = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    }))
    renderer.toneMapping = NeutralToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    this.set = new BodySet(new Stage(model, true), true)
    this.set.stage.scene.add(this.shapes.group)
    this.controls = new OrbitControls(this.camera, canvas)
    this.controls.minDistance = 0.09
    this.controls.maxDistance = 40
    this.controls.maxPolarAngle = Math.PI * 0.94
    this.controls.zoomToCursor = true
  }
  resize(width: number, height: number) {
    this.renderer.setSize(width, height, false)
    this.camera.aspect = width / height
    this.projection()
  }
  private projection() {
    // Fit the composed view on narrow screens without backing through a
    // wall. Only the spectator lens changes. The head cameras are separate.
    const aspect = this.angle === 'Scene' && this.shot?.aspect
    this.camera.zoom = aspect ? Math.min(1, this.camera.aspect / aspect) : 1
    this.camera.updateProjectionMatrix()
  }
  arrange(w: PhysicalWorld, shot?: Study['camera']) {
    this.shot = shot
    this.actor = 0
    this.set.arrange(w)
    this.shapes.arrange(w)
    this.frame(
      w,
      w.fixture.name === anatomyStudy.fixture.name && w.rigs.length === 1 ? 'Studio' : 'Scene',
    )
  }
  private facing(w: PhysicalWorld) {
    const [x, y, z, q] = w.orientation('p' + this.actor + '_Hips')
    return Math.atan2(2 * (x * z + q * y), 1 - 2 * (x * x + y * y))
  }
  private origin(w: PhysicalWorld) {
    const prefix = 'p' + this.actor + '_'
    const root = v(...w.at(prefix + 'Hips'))
    if (this.angle === 'Work area') {
      // Keep the approach and supporting surface in view even before
      // the hand comes up. Follow the person, never an object handle.
      return root.add(
        v(-0.1, 0.195, 0.31)
          .multiplyScalar(w.rigs[this.actor].scale)
          .applyAxisAngle(v(0, 1), this.facing(w)),
      )
    }
    if (this.angle === 'Portrait') return v(...w.at(prefix + 'Head')).add(v(0, 0.016, 0))
    if (this.angle === 'Hands') {
      const active = w.active(this.actor).filter((c) => c.kind === 'reach')
      const side = active.at(-1)?.side ?? 'R'
      const point = v(...w.at(prefix + 'Hand_' + side))
      if (active.some((c) => c.side !== side))
        point.lerp(v(...w.at(prefix + 'Hand_' + (side === 'L' ? 'R' : 'L'))), 0.5)
      return point.add(v(0, -0.055, 0))
    }
    return root
  }
  frame(w: PhysicalWorld, angle: Angle) {
    if (angle === 'Studio' && !w.fixture.people[this.actor]?.anatomy) angle = 'Scene'
    this.angle = angle
    const { camera, controls } = this
    const front = angle === 'Work area' ? this.facing(w) : (w.fixture.people[this.actor].yaw ?? 0)
    const centre = this.origin(w)
    const delta = v(2.38, 0.6, 1.83)
    const other = 'p' + (this.actor === 0 ? 1 : 0) + '_Hips'
    const others = w.rigs.length > 1 && centre.distanceTo(v(...w.at(other))) < 1.75
    switch (angle) {
      case 'Studio': {
        const scale = w.rigs[this.actor].scale
        centre.y -= 0.022 * scale
        delta.set(0.94, 0.105, 3.26).multiplyScalar(scale)
        break
      }
      case 'Overhead':
        delta.set(0.01, 4, 0.01)
        break
      case 'Work area':
        delta.set(-0.99, 0.56, 0.55).multiplyScalar(w.rigs[this.actor].scale)
        break
      case 'Hands':
        delta.set(0.66, 0.26, 0.28)
        break
      case 'Portrait':
        delta.set(0.24, 0.065, 0.76)
        break
      case 'Follow':
        delta.set(2.4, 0.45, 2.55)
        break
      case 'Courtyard':
        delta.set(4.2, 4.12, 7.4)
        break
      default:
        if (others) {
          centre.lerp(v(...w.at(other)), 0.5)
          delta.set(3.29, 0.63, 1.43)
        } else if (w.fixture.objects?.length && w.spec.room.tables.length) {
          centre.lerp(v(...w.at('loose0')), 0.45)
          delta.set(-2.72, 0.81, 1.93)
        } else if (w.fixture.palace) delta.set(2.2, 0.72, 3.4)
        centre.y -= 0.045
    }
    this.focus.copy(this.origin(w))
    delta.applyAxisAngle(v(0, 1), front)
    if (angle === 'Scene' && this.shot) {
      centre.fromArray(this.shot.target)
      delta.fromArray(this.shot.eye).sub(centre)
    }
    this.projection()
    if (angle !== 'Studio' && camera.aspect < 1 && !(angle === 'Scene' && this.shot?.aspect))
      delta.multiplyScalar(Math.min(1.8, 1 / camera.aspect))
    camera.position.copy(centre).add(delta)
    controls.target.copy(centre)
    controls.zoomToCursor = angle !== 'Studio'
    controls.update()
    if (angle === 'Studio') this.studio.start(camera, centre)
  }
  draw(w: PhysicalWorld) {
    const { camera, controls, set, renderer, angle } = this
    if (angle === 'Follow' || angle === 'Hands' || angle === 'Work area' || angle === 'Portrait') {
      const next = this.origin(w)
      const shift = next.clone().sub(this.focus)
      controls.target.add(shift)
      camera.position.add(shift)
      this.focus.copy(next)
    }
    controls.update()
    set.pose(w)
    if (angle === 'Studio') {
      this.studio.draw(
        renderer,
        camera,
        set.stage.rigs.get('p' + this.actor)!,
        w,
        this.actor,
        this.layer,
        this.shapes,
      )
      return
    }
    this.shapes.draw(w, this.layer, set.stage.scene)
    if (this.layer === 'solids') {
      renderer.render(this.shapes.scene, camera)
      return
    }
    set.stage.tick(
      w.tick / hz,
      camera.position,
      controls.target,
      v(...w.at('p' + this.actor + '_Head')),
    )
    renderer.render(set.stage.scene, camera)
  }
}
