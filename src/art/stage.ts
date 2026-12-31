import { Group, InstancedMesh, type Object3D, type PerspectiveCamera, type Vector3 } from 'three'
import { hz } from '../core/gait.ts'
import { Rig } from '../motion/rig.ts'
import { itemBase, lookFromEyes, poseBody } from '../motion/body.ts'
import type { Body, Panel, Room, State, XYZ } from '../world/types.ts'
import { objectOrigin } from '../world/orientation.ts'
import { obstructs } from '../world/geometry.ts'
import { Grounding } from './grounding.ts'
import { CostumeLight } from './costume.ts'
import { Architecture } from './set.ts'
import { shade } from './paint.ts'
import { markingSurface } from './marks.ts'
import { chest, panel, portable, table } from './props.ts'
import { pavilion, roofBox } from './estate.ts'

// Each scene owns its layers, animated skeletons and fixtures. The spectator
// can cut away the roof in its own scene, even during a sensor capture.
export class Stage extends Architecture {
  readonly rigs = new Map<string, Rig>()
  readonly furniture = new Group()
  private gaze = new Map<string, ReturnType<typeof poseBody>>()
  private pool: Rig[] = []
  private finish = new CostumeLight()
  private grounding?: Grounding
  private model: Object3D
  private spectator: boolean
  private lids: Group[] = []
  private screens: Group[] = []
  private panels: Panel[] = []
  private loads: Group[] = []
  private surfaces: (ReturnType<typeof markingSurface> | undefined)[] = []
  private covers: { cover: Group; box: ReturnType<typeof roofBox> }[] = []
  private roofModules = new Map<number, Group>()
  constructor(model: Object3D, spectator = false) {
    super(spectator)
    this.model = model
    this.spectator = spectator
    this.scene.add(this.furniture)
  }
  arrange(s: Room & { people: Pick<Body, 'id' | 'fabric'>[] }) {
    // Old private images must retain the old pattern. A spectator can
    // see the closer craftsmanship without changing a decision packet.
    const detailed = s.joinery === true || (this.spectator && !!s.westRooms)
    this.furnish(!!s.westRooms, s.floor, s.courtBounds, s.westRooms === 'screens', detailed)
    for (const { cover } of this.covers) {
      cover.traverse((o) => {
        if (o instanceof InstancedMesh) o.dispose()
      })
      this.scene.remove(cover)
    }
    this.covers = (s.canopies ?? []).map(({ x, z, bays, yaw }) => {
      if (!this.roofModules.has(bays)) this.roofModules.set(bays, pavilion(bays, true, true))
      const cover = this.roofModules.get(bays)!.clone()
      cover.position.set(x, 0, z)
      cover.rotation.y = yaw
      this.scene.add(cover)
      return { cover, box: roofBox(x, z, bays, yaw) }
    })
    this.furniture.traverse((o) => {
      if (o instanceof InstancedMesh) o.dispose()
    })
    this.furniture.clear()
    const cases = s.cases.map(chest)
    this.lids = cases.map((c) => c.lid)
    this.screens = s.panels.map((p) => panel(p, !!(s.floor || s.westRooms), detailed))
    this.panels = s.panels
    this.surfaces.forEach((layer) => layer?.dispose())
    this.loads = s.items.map((item) => portable(item, this.spectator && !!(s.floor || s.westRooms)))
    this.surfaces = s.items.map((item, i) =>
      item.marks ? markingSurface(this.loads[i], item) : undefined,
    )
    for (const group of [
      ...s.tables.map(table),
      ...cases.flatMap((c) => [c.base, c.lid]),
      ...this.screens,
      ...this.loads,
    ])
      this.furniture.add(group)
    this.grounding?.dispose()
    this.grounding = undefined
    if (this.spectator && (s.westRooms || s.floor)) {
      this.grounding = new Grounding(2 * s.people.length + s.items.length)
      this.scene.add(this.grounding.mesh)
    }
    this.rigs.clear()
    this.gaze.clear()
    while (this.pool.length < s.people.length) {
      const rig = new Rig(this.model, this.spectator && !this.pool.length)
      rig.group.add(shade(0.92, 0.74, 0.42))
      this.pool.push(rig)
      this.scene.add(rig.group)
    }
    this.pool.forEach((r, i) => {
      r.group.visible = i < s.people.length
      if (r.group.visible) {
        for (const piece of r.pieces) {
          if (this.spectator) this.finish.apply(piece, !!s.westRooms || !!s.floor)
          piece.castShadow = this.spectator && (i === 0 || !!s.westRooms || !!s.floor)
          piece.receiveShadow = this.spectator && (!!s.westRooms || !!s.floor)
        }
        r.dye(s.people[i].fabric)
        this.rigs.set(s.people[i].id, r)
      }
    })
  }
  figures(pose: (id: string, rig: Rig) => void) {
    this.grounding?.begin()
    for (const [id, rig] of this.rigs) {
      pose(id, rig)
      this.grounding?.feet(rig)
    }
    this.grounding?.finish()
  }
  pose(s: State) {
    this.grounding?.begin()
    for (const p of s.people) {
      const rig = this.rigs.get(p.id)!
      this.gaze.set(p.id, poseBody(rig, s, p))
      this.grounding?.feet(rig)
    }
    s.cases.forEach((c, i) => (this.lids[i].rotation.x = -c.angle))
    this.panels = s.panels
    s.panels.forEach((p, i) => {
      this.screens[i].visible = !p.open
      if (p.rail) this.screens[i].position.set(p.x, p.y, p.z)
    })
    s.items.forEach((item, i) => {
      const load = this.loads[i]
      const base = itemBase(item, this.rigs, s.items)
      this.grounding?.load(s, item, base)
      load.position.copy(objectOrigin(item, base))
      if (item.rotation) load.quaternion.copy(item.rotation)
      else load.quaternion.identity()
      this.surfaces[i]?.draw(item)
    })
    this.grounding?.finish()
    if (!s.floor) this.petals.tick(s.tick / hz)
  }
  eyes(camera: PerspectiveCamera, p: Body) {
    const { lower, head, eyes } = this.gaze.get(p.id)!
    lookFromEyes(camera, this.rigs.get(p.id)!, p, lower, head, eyes)
  }
  override tick(t: number, eye: Vector3, focus: XYZ, head?: Vector3) {
    if (!this.spectator) return
    super.tick(t, eye, focus, head)
    for (const { cover, box } of this.covers)
      this.cut(
        cover,
        !this.exterior && (obstructs(eye, focus, box) || (!!head && obstructs(eye, head, box))),
      )
    this.panels.forEach((p, i) => {
      const nearHead =
        head && obstructs(eye, head, { ...p, width: p.width + 0.23, depth: p.depth + 0.23 })
      this.cut(this.screens[i], !this.exterior && (!!nearHead || obstructs(eye, focus, p)))
    })
  }
}
