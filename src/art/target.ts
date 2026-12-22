import { DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three'
import type { Point } from '../core/plan.ts'
import { clamp } from '../core/plan.ts'

// A short-lived floor mark gives feedback without drawing over the character.
export class Target {
  group = new Group()
  private mat = new MeshBasicMaterial({
    color: 0xffe9a7,
    transparent: true,
    side: DoubleSide,
    depthWrite: false,
  })
  private start = 0
  constructor() {
    const rim = new Mesh(new RingGeometry(0.94, 1, 56), this.mat)
    const dot = new Mesh(new RingGeometry(0, 0.16, 16), this.mat)
    this.group.add(rim, dot)
    this.group.rotation.x = -Math.PI / 2
    this.group.visible = false
  }
  show(t: number, p: Point) {
    this.start = t
    this.group.visible = true
    this.group.position.set(p.x, 0.012, p.z)
  }
  tick(t: number) {
    if (!this.group.visible) return
    const f = clamp((t - this.start) / 1.08)
    this.group.scale.setScalar(0.12 + 0.125 * (1 - (1 - f) ** 4))
    this.mat.opacity = 1 - f * f
    this.group.visible = f < 1
  }
}
