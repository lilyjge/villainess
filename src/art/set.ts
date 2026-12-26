import { cutSurface } from './cut.ts'
import { estate, westChambers } from './estate.ts'
import { Color, DirectionalLight, FogExp2, Group, HemisphereLight, Scene, Vector3 } from 'three'
import { crosses, hall } from '../core/plan.ts'
import type { Point, Rect } from '../core/plan.ts'
import { stoneFloor } from './floor.ts'
import { doors, railing, roof } from './gallery.ts'
import { moonGate, border } from './courtyard.ts'
import { garden, Petals } from './garden.ts'

export class Architecture {
  scene = new Scene()
  petals = new Petals()
  floor = stoneFloor()
  private arch: ReturnType<typeof moonGate>
  private plain: Group
  private ceiling: Group
  private carved?: Group
  private doors: ReturnType<typeof doors>
  private plainRail: Group
  private rail: Group
  private carvedRail?: Group
  private outside: ReturnType<typeof border>
  private trees: ReturnType<typeof garden>
  private key = new DirectionalLight(0xffe3b9, 4.28)
  exterior = false
  private grounds?: ReturnType<typeof estate>
  private otherFrame?: ReturnType<typeof westChambers>
  private custom = false
  private shadeCuts = false
  protected furnish(
    rooms: boolean,
    floor?: Rect,
    extension?: Rect,
    recessed = false,
    detailed = false,
  ) {
    const nextCeiling = detailed && rooms ? (this.carved ??= roof(true)) : this.plain
    if (this.ceiling !== nextCeiling) {
      this.scene.remove(this.ceiling, this.rail)
      this.ceiling = nextCeiling
      this.rail = detailed && rooms ? (this.carvedRail ??= railing(true)) : this.plainRail
      this.scene.add(this.ceiling, this.rail)
    }
    this.custom = !!floor
    this.shadeCuts = !!floor || rooms
    for (const part of [
      this.arch,
      this.ceiling,
      this.rail,
      this.doors.rear,
      this.trees.side,
      this.trees.grove,
      this.trees.path,
      this.petals.mesh,
      ...Object.values(this.outside),
    ])
      part.visible = !floor
    // Reuse the paving at its native texel density, centred on the actual
    // walkable footprint. The light keeps its direction when the origin moves.
    const x = floor ? (floor.left + floor.right) / 2 : 0
    const z = floor
      ? (floor.near + floor.far) / 2
      : extension
        ? (extension.near + extension.far) / 2
        : -4
    const width = floor ? floor.right - floor.left : 28
    const depth = floor
      ? floor.near - floor.far
      : extension
        ? extension.near - extension.far + 4
        : 28
    this.floor.position.set(x, 0, z)
    this.floor.scale.set(width / 28, 1, depth / 28)
    this.floor.material.map!.repeat.set((6 * width) / 28, (6 * depth) / 28)
    this.key.position.set(x + 9.5, 6.67, z - 3.75)
    this.key.target.position.set(x, 0, z)
    const span = extension ? 14.8 : 11
    Object.assign(this.key.shadow.camera, {
      left: -span,
      right: span,
      top: extension ? 9 : 7,
      bottom: extension ? -9 : -7,
    })
    this.key.shadow.camera.updateProjectionMatrix()
    if (this.scene.fog instanceof FogExp2) this.scene.fog.density = 0.022
    if (rooms && !this.grounds) {
      this.grounds = estate(recessed)
      const { roof, west, north, wings, outer } = this.grounds
      this.scene.add(roof, west, north, wings, outer)
    } else if (rooms && this.grounds && this.grounds.recessed !== recessed) {
      const next = this.otherFrame ?? westChambers(recessed)
      const { west, jambs, recessed: previous } = this.grounds
      this.otherFrame = { west, jambs, recessed: previous }
      this.scene.remove(west)
      Object.assign(this.grounds, next)
      this.scene.add(next.west)
    }
    this.doors.wall.visible = !rooms && !floor
    this.outside.hall.visible = !floor && !extension
    if (this.grounds) {
      const { roof, west, north, wings, outer } = this.grounds
      for (const part of [roof, west, north, wings, outer]) part.visible = rooms
      north.visible = rooms && !extension
      this.grounds.outer.visible = false
    }
  }
  constructor(spectator = false) {
    this.arch = moonGate(spectator)
    this.ceiling = this.plain = roof()
    this.doors = doors()
    this.rail = this.plainRail = railing()
    this.outside = border(spectator)
    this.trees = garden(spectator)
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
      sun,
      sun.target,
      fill,
      hemi,
      rim,
      this.petals.mesh,
    )
  }

  // Cut away the near side of the gallery without changing the logical obstacles.
  protected cut(group: Group, hidden: boolean) {
    if (group.userData.cut === hidden && group.userData.shadeCuts === this.shadeCuts) return
    group.userData.shadeCuts = this.shadeCuts
    group.userData.cut = hidden
    group.traverse((o) => cutSurface(o, hidden, this.shadeCuts))
  }
  tick(t: number, eye: Vector3, focus: Point & { y: number }, head?: Vector3) {
    if (this.custom) return
    this.petals.tick(t)
    for (const { x, z, group, stone } of this.trees.foreground) {
      let cut = false
      if (head && !this.exterior) {
        const dx = eye.x - head.x,
          dz = eye.z - head.z
        const along = ((x - head.x) * dx + (z - head.z) * dz) / (dx * dx + dz * dz || 1)
        const k = Math.max(0, Math.min(1, along))
        const radius = (stone ? 0.72 * stone + 0.22 : 1.85) + (group.userData.cut ? 0.19 : 0)
        // Check low obstacles against the sight line to the hem as well
        // as the head. A stone near the lens can fill half the picture.
        const height = stone ? 1.56 * stone : 4
        const base = stone ? Math.max(0.08, focus.y * 2 - head.y) : head.y
        // Allow an overhang past the trunk, including branches beside
        // the head. Leave the rest of the garden in the shot.
        cut =
          along * Math.hypot(dx, dz) > (stone ? 0 : -0.76) &&
          base + (eye.y - base) * k < height &&
          Math.hypot(x - head.x - dx * k, z - head.z - dz * k) < radius
      }
      this.cut(group, cut)
    }
    if (this.grounds) {
      this.grounds.outer.visible = this.exterior
      this.grounds.roof.position.y = this.exterior ? 4.22 : 3.76
      if (this.scene.fog instanceof FogExp2) this.scene.fog.density = this.exterior ? 0.014 : 0.022
    }
    if (this.exterior && this.grounds) {
      for (const group of [
        this.ceiling,
        this.rail,
        this.trees.side,
        this.arch,
        this.doors.rear,
        ...Object.values(this.outside),
        this.grounds.north,
        this.grounds.west,
        this.grounds.roof,
        ...this.grounds.wings.children,
      ])
        this.cut(group as Group, false)
      return
    }
    if (this.grounds?.roof.visible) {
      const above = eye.y > 2.9 || eye.x < hall.wall
      this.cut(this.grounds.roof, above)
      this.cut(
        this.grounds.west,
        above || this.grounds.jambs.some((b) => crosses(eye, head ?? focus, b)),
      )
      this.cut(this.grounds.north, eye.z < -14.5)
      this.grounds.wings.children.forEach((wing, i) =>
        this.cut(wing as Group, i === 0 ? eye.x < -7 : i === 1 ? eye.x > 7 : eye.z < -20),
      )
    }
    // The beam underside is at 2.804 m. Leave room for the near plane
    // and projecting brackets during a pan across one of the four bays.
    this.cut(this.ceiling, eye.y > 2.66 || (eye.x < hall.wall && eye.y > 2.15))
    this.cut(this.doors.wall, eye.x < hall.wall + 0.1)
    this.cut(this.doors.rear, eye.z > hall.front - 0.1)
    this.cut(this.rail, eye.x > hall.rail - 0.13 && eye.y < 5)
    this.cut(this.outside.back, eye.z > 6.32)
    this.cut(this.outside.left, eye.x < -6)
    this.cut(this.outside.right, eye.x > 6)
    this.cut(this.outside.hall, eye.z < -14.5)
    this.cut(
      this.trees.side,
      eye.x > hall.rail && eye.z > hall.end - 1 && eye.y < (this.grounds?.roof.visible ? 10 : 6),
    )
    // Keep the gate in frame when looking through its actual opening.
    const k = (hall.arch.z - eye.z) / (focus.z - eye.z)
    const dx = eye.x + k * (focus.x - eye.x) - hall.arch.x
    const dy = eye.y + k * (focus.y - eye.y) - hall.arch.center
    this.cut(this.arch, k > 0 && k < 1 && Math.hypot(dx, dy) > hall.arch.radius - 0.46)
  }
}
