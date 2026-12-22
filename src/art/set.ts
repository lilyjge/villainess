import { Color, DirectionalLight, FogExp2, Group, HemisphereLight, Scene, Vector3 } from 'three'
import { barriers, crosses, hall } from '../core/plan.ts'
import type { Point } from '../core/plan.ts'
import { stoneFloor } from './floor.ts'
import { doors, railing, roof } from './gallery.ts'
import { offeringStand, privacyScreen } from './furniture.ts'
import { moonGate, border } from './courtyard.ts'
import { garden, Petals } from './garden.ts'
import { Sachet } from './sachet.ts'

export class Gallery {
  scene = new Scene()
  sachet = new Sachet()
  petals = new Petals()
  floor = stoneFloor()
  private arch = moonGate()
  private ceiling = roof()
  private doors = doors()
  private rail = railing()
  private outside = border()
  private screen = privacyScreen()
  private trees = garden()
  private stand = offeringStand()
  private key = new DirectionalLight(0xffe3b9, 4.28)
  constructor() {
    this.scene.background = new Color(0xffeccf)
    this.scene.fog = new FogExp2(0xffdfbb, 0.022)
    const hemi = new HemisphereLight(0xdcdfff, 0xffc5b1, 1.06)
    const fill = new DirectionalLight(0xffeeee, 1.18)
    fill.position.set(-4, 3, 7)
    const rim = new DirectionalLight(0xffeddf, 0.96)
    rim.position.set(3, 1.8, -5)
    const sun = this.key
    sun.position.set(9.5, 6.67, -7.75)
    sun.target.position.set(0, 0, -4)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, {
      near: 0.12,
      far: 35,
      left: -11,
      right: 11,
      bottom: -7,
      top: 7,
    })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.bias = -0.00021
    sun.shadow.normalBias = 0.013
    sun.shadow.radius = 2
    this.scene.add(
      this.floor,
      this.arch,
      this.trees.side,
      this.trees.grove,
      this.trees.path,
      this.ceiling,
      this.doors.wall,
      this.doors.rear,
      this.rail,
      this.outside.left,
      this.outside.right,
      this.outside.hall,
      this.outside.back,
      this.screen,
      this.stand,
      this.sachet.root,
      sun,
      sun.target,
      fill,
      hemi,
      rim,
      this.petals.mesh,
    )
  }

  // Cut away the near side of the gallery without changing the logical obstacles.
  private cut(group: Group, hidden: boolean) {
    if (group.userData.cut === hidden) return
    group.userData.cut = hidden
    group.traverse((o) => o.layers.set(hidden ? 1 : 0))
  }
  tick(t: number, eye: Vector3, focus: Point & { y: number }) {
    this.petals.tick(t)
    this.cut(this.ceiling, eye.y > 2.92 || (eye.x < hall.wall && eye.y > 2.15))
    this.cut(this.doors.wall, eye.x < hall.wall + 0.1)
    this.cut(this.doors.rear, eye.z > hall.front - 0.1)
    this.cut(this.rail, eye.x > hall.rail - 0.13 && eye.y < 5)
    this.cut(this.outside.back, eye.z > 6.32)
    this.cut(this.outside.left, eye.x < -6)
    this.cut(this.outside.right, eye.x > 6)
    this.cut(this.outside.hall, eye.z < -14.5)
    this.cut(this.trees.side, eye.x > 3.3 && eye.z > hall.end - 1 && eye.y < 6)
    // Keep the gate in frame when looking through its actual opening.
    const k = (hall.arch.z - eye.z) / (focus.z - eye.z)
    const dx = eye.x + k * (focus.x - eye.x) - hall.arch.x
    const dy = eye.y + k * (focus.y - eye.y) - hall.arch.center
    this.cut(this.arch, k > 0 && k < 1 && Math.hypot(dx, dy) > hall.arch.radius - 0.46)
    this.cut(this.screen, eye.y < 3.65 && crosses(eye, focus, barriers.screen))
    // Keep the hook visible together with the pouch, even if the line of
    // sight to the hand runs directly through the stand's footprint.
    this.cut(this.stand, eye.y < 0.84 && crosses(eye, eye, barriers.stand))
  }
}
