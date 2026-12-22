import { PerspectiveCamera, Vector3 } from 'three'
import { angle, clamp, ease, hall, mix } from './core/plan.ts'
import type { Point } from './core/plan.ts'

export type Shot = 'portrait' | 'figure' | 'gallery'
const frames = {
  portrait: { h: 0.72, el: 0.041, focus: 1.513 },
  figure: { h: 2.64, el: 0.012, focus: 0.8 },
  gallery: { h: 5.4, el: 0.36, focus: 0.57 },
}
type Pointer = { x: number; y: number }
export class Lens {
  camera = new PerspectiveCamera(28, 1, 0.035, 72)
  focus = new Vector3()
  shot: Shot = 'figure'
  onTap = (x: number, y: number) => {
    void x
    void y
  }
  onManual = () => {}
  private yaw = 0.075
  private tilt = frames.figure.el
  private height = frames.figure.h
  private targetYaw = 0.075
  private targetEl = frames.figure.el
  private targetH = frames.figure.h
  private offset = new Vector3()
  private pan = new Vector3()
  private aim = new Vector3()
  private anchor: Point | null = null
  private fingers = new Map<number, Pointer>()
  private drag = 0
  private frameAll = false
  private clickedAt = 0
  spin = false
  get heading() {
    return this.yaw
  }
  get detached() {
    return this.anchor !== null
  }
  constructor(private canvas: HTMLCanvasElement) {
    this.camera.layers.enable(0)
    canvas.addEventListener('pointerdown', (e) => {
      if (!this.fingers.size) {
        this.drag = 0
        this.clickedAt = performance.now()
      } else this.drag = 99
      canvas.setPointerCapture(e.pointerId)
      this.fingers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    })
    canvas.addEventListener('contextmenu', (e) => e.preventDefault())
    canvas.addEventListener('pointercancel', (e) => this.fingers.delete(e.pointerId))
    canvas.addEventListener('lostpointercapture', (e) => this.fingers.delete(e.pointerId))
    canvas.addEventListener('pointerup', (e) => {
      if (
        this.fingers.has(e.pointerId) &&
        this.drag < 5 &&
        !e.shiftKey &&
        e.button === 0 &&
        performance.now() - this.clickedAt < 650
      )
        this.onTap(e.clientX, e.clientY)
      this.fingers.delete(e.pointerId)
    })
    canvas.addEventListener('pointermove', (e) => {
      const prev = this.fingers.get(e.pointerId)
      if (!prev) return
      const dx = e.clientX - prev.x,
        dy = e.clientY - prev.y
      this.drag += Math.hypot(dx, dy)
      if (this.fingers.size === 2) {
        let other: Pointer | undefined
        this.fingers.forEach((v, k) => {
          if (k !== e.pointerId) other = v
        })
        if (other) {
          const p: Pointer = other
          const old = Math.hypot(prev.x - p.x, prev.y - p.y),
            now = Math.hypot(e.clientX - p.x, e.clientY - p.y)
          if (old > 20 && now > 20) {
            if (this.targetH > 3.3) this.panCourt(dx * 0.5, dy * 0.5)
            this.zoom(old / now)
          }
        }
      } else if (e.shiftKey || e.buttons === 2 || e.buttons === 4) {
        if (this.targetH > 3.3 || this.anchor) this.panCourt(dx, dy)
        else {
          const s = this.height / this.canvas.clientHeight
          this.pan.x -= Math.cos(this.yaw) * s * dx
          this.pan.z += Math.sin(this.yaw) * s * dx
          this.pan.y = clamp(this.pan.y + dy * s, -1.5, 1.8)
          this.pan.clampLength(0, 3)
        }
      } else {
        this.targetYaw = angle(this.targetYaw - 0.0055 * dx)
        this.targetEl = clamp(this.targetEl + 0.005 * dy, -0.31, 1.32)
      }
      if (this.drag >= 5) {
        this.spin = false
        this.onManual()
      }
      prev.x = e.clientX
      prev.y = e.clientY
    })
    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        const k = e.deltaMode === 1 ? 15 : 1
        this.zoom(Math.exp(clamp(e.deltaY * k * 0.00145, -0.6, 0.6)))
      },
      { passive: false },
    )
  }
  private panCourt(dx: number, dy: number) {
    // Detach from the moving character when the observer drags the wide view.
    this.anchor ??= { x: this.focus.x - this.offset.x, z: this.focus.z - this.offset.z }
    const u = this.height / this.canvas.clientHeight
    const depth = dy / Math.max(0.3, Math.sin(this.tilt))
    const { bounds } = hall,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw)
    this.pan.x = clamp(
      this.pan.x - u * (dx * c + depth * s),
      bounds.left - this.anchor.x,
      bounds.right - this.anchor.x,
    )
    this.pan.z = clamp(
      this.pan.z + u * (dx * s - depth * c),
      bounds.far - this.anchor.z,
      bounds.near - this.anchor.z,
    )
  }
  zoom(ratio: number) {
    this.targetH = clamp(this.targetH * ratio, 0.404, 9.4)
    if (this.targetH > 3.3) this.targetEl = Math.max(this.targetEl, 0.18)
    if (this.targetH < 1.55) this.targetEl = Math.min(this.targetEl, 0.15)
    this.onManual()
  }
  resize(w: number, h: number) {
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }
  frame(mode: Shot, actorYaw = 0, group = false) {
    this.anchor = null
    this.shot = mode
    this.frameAll = group && mode === 'gallery'
    this.targetH = this.frameAll ? 7.46 : frames[mode].h
    this.targetYaw = mode === 'gallery' ? 0 : actorYaw - (mode === 'portrait' ? 0.48 : 0.405)
    this.targetEl = this.frameAll ? 0.55 : frames[mode].el
    this.pan.set(0, 0, 0)
    this.spin = false
  }
  follow() {
    this.anchor = null
    this.frameAll = false
    this.pan.set(0, 0, 0)
  }
  direct(height: number, yaw: number, tilt: number, x = 0, y = 0, z = 0) {
    this.targetH = height
    this.targetYaw = yaw
    this.targetEl = tilt
    this.pan.set(x, y, z)
  }
  tick(dt: number, point: Point, immediate = false, head?: Vector3) {
    const k = immediate ? 1 : 1 - Math.exp(-9 * dt)
    if (this.spin) this.targetYaw = angle(this.targetYaw + dt * 0.29)
    this.yaw = angle(this.yaw + angle(this.targetYaw - this.yaw) * k)
    this.tilt = mix(this.tilt, this.targetEl, k)
    this.height = mix(this.height, this.targetH, k)
    this.offset.lerp(this.pan, k)
    const narrow = clamp((0.88 - this.camera.aspect) * 1.95)
    const h = this.height * (1 + (this.frameAll ? 0.52 : 0.23) * narrow)
    const body = ease((this.height - 0.72) / 1.92)
    const headTarget =
      frames.portrait.focus + (head && !this.anchor && !this.frameAll ? head.y - 1.52 : 0)
    const y = mix(
      mix(headTarget, frames.figure.focus, body),
      frames.gallery.focus,
      ease((this.height - 2.64) / 2.76),
    )
    this.aim
      .set(
        this.anchor?.x ?? (this.frameAll ? 0 : point.x),
        y,
        this.anchor?.z ?? (this.frameAll ? -1.37 : point.z),
      )
      .add(this.offset)
    if (head && !this.frameAll && !this.anchor) {
      this.aim.x += (head.x - point.x) * (1 - body)
      this.aim.z += (head.z - point.z) * (1 - body)
    }
    this.focus.lerp(this.aim, immediate ? 1 : 1 - Math.exp(-14 * dt))
    const d = h / (2 * Math.tan((this.camera.fov * Math.PI) / 360))
    this.camera.position.set(
      this.focus.x + d * Math.sin(this.yaw) * Math.cos(this.tilt),
      Math.max(0.116, this.focus.y + d * Math.sin(this.tilt)),
      this.focus.z + d * Math.cos(this.yaw) * Math.cos(this.tilt),
    )
    this.camera.lookAt(this.focus)
    this.camera.updateMatrixWorld()
  }
}
