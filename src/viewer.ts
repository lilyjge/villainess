import { shadowCut } from './art/cut.ts'
import { posture, torso, crouch } from './world/posture.ts'
import {
  NeutralToneMapping,
  PCFShadowMap,
  WebGLRenderer,
  Vector3,
  Vector2,
  Raycaster,
  Mesh,
  type Object3D,
} from 'three'
import { DepthOfField } from './art/depth.ts'
import { Stage } from './art/stage.ts'
import { Lens, type Shot } from './view.ts'
import type { Trial } from './content/recordings.ts'
import { hall } from './core/plan.ts'
import { hz, type State } from './world/types.ts'

// This camera can orbit, cut away walls or revisit a moment while every eye
// keeps its original projection. No picking in this scene drives the actors.
export class Viewer {
  readonly lens: Lens
  private stage: Stage
  private renderer: WebGLRenderer
  private depth: DepthOfField
  private canvas: HTMLCanvasElement
  private wide?: Trial['view']
  private redrawUntil = 0
  private posed?: State
  private tick = -1
  private draws = 0
  private focus = new Vector3()

  constructor(canvas: HTMLCanvasElement, model: Object3D) {
    this.canvas = canvas
    this.lens = new Lens(canvas)
    const r = (this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
    }))
    r.shadowMap.enabled = true
    r.shadowMap.type = PCFShadowMap
    r.toneMapping = NeutralToneMapping
    r.toneMappingExposure = 1.06
    this.stage = new Stage(model, true)
    this.depth = new DepthOfField(r)
    new ResizeObserver(() => this.resize()).observe(canvas)
    this.resize()
  }
  resize() {
    const w = this.canvas.clientWidth || 1,
      h = this.canvas.clientHeight || 1
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2, Math.sqrt(2430000 / (w * h))))
    this.renderer.setSize(w, h, false)
    this.lens.resize(w, h)
    this.refresh()
  }
  refresh() {
    this.redrawUntil = performance.now() + 1300
  }
  arrange(s: State, wide?: Trial['view']) {
    this.stage.arrange(s)
    this.lens.bounds = s.floor ?? s.courtBounds ?? hall.bounds
    this.posed = undefined
    this.wide = wide
    // Frame any group about its actual starting bounds, not a fixed mark.
    const bounds = [
      ...s.people,
      ...s.tables.filter((t) => !s.courtBounds || t.z >= hall.bounds.far),
    ]
    const x = bounds.map((p) => p.x),
      z = bounds.map((p) => p.z)
    this.focus.set((Math.min(...x) + Math.max(...x)) / 2, 0, (Math.min(...z) + Math.max(...z)) / 2)
    if (s.floor && !wide) {
      const { left, right, near, far } = s.floor
      this.focus.set((left + right) / 2, 0, (near + far) / 2)
      this.wide = {
        height: Math.max(
          3,
          (right - left) / Math.max(0.7, this.lens.camera.aspect),
          (near - far) * 0.7 + 1.2,
        ),
        yaw: 0.05,
        tilt: 0.66,
      }
    }
    this.refresh()
  }
  frame(mode: Shot, s: State, seat: number) {
    this.lens.frame(mode, s.people[seat].yaw)
    if (mode === 'gallery' && this.wide) {
      const { height, yaw, tilt } = this.wide
      this.lens.direct(height, yaw, tilt)
    }
    this.refresh()
  }
  draw(s: State, seat: number, dt = 0, immediate = false) {
    const { lens, stage } = this
    if (this.posed !== s || this.tick !== s.tick) {
      stage.pose(s)
      this.posed = s
      this.tick = s.tick
    } else if (!immediate && !lens.spin && performance.now() > this.redrawUntil) return false
    const p = s.people[seat],
      wide = lens.shot === 'gallery'
    const head = wide ? undefined : stage.rigs.get(p.id)!.world('Head', new Vector3())
    lens.tick(
      dt,
      wide ? this.focus : torso(p, 1.32),
      immediate,
      head,
      p.support ? posture(p.support).drop : p.bend ? crouch(p.bend).drop : 0,
    )
    stage.tick(s.tick / hz, lens.camera.position, lens.focus, lens.detached ? undefined : head)
    this.depth.render(
      this.renderer,
      stage.scene,
      lens.camera,
      lens.camera.position.distanceTo(lens.focus),
      lens.shot === 'portrait',
      !!s.westRooms || !!s.floor,
    )
    this.draws++
    return true
  }
  exterior(enabled: boolean) {
    this.stage.exterior = enabled
    this.refresh()
  }
  // Resolve only a spectator tap. Use the actual posed geometry and the
  // spectator's current cutaways. No actor gets this ray or its hit point.
  pick(x: number, y: number) {
    const rect = this.canvas.getBoundingClientRect()
    const ndc = new Vector2(
      (2 * (x - rect.left)) / rect.width - 1,
      1 - (2 * (y - rect.top)) / rect.height,
    )
    const ray = new Raycaster()
    ray.setFromCamera(ndc, this.lens.camera)
    const surfaces: Mesh[] = []
    this.stage.scene.traverseVisible((o) => {
      if (o instanceof Mesh && !shadowCut(o) && o.layers.test(this.lens.camera.layers))
        surfaces.push(o)
    })
    const hit = ray.intersectObjects(surfaces, false)[0]
    if (hit)
      for (const [id, rig] of this.stage.rigs)
        if (rig.pieces.some((piece) => piece === hit.object)) return id
  }
  stats() {
    const { calls, triangles } = this.renderer.info.render
    return {
      draws: this.draws,
      drawCalls: calls,
      triangles,
      width: this.canvas.width,
      height: this.canvas.height,
    }
  }
}
