// The spectator may disturb the scene, but never edits a pose or sends
// private target identifiers to an inhabitant.
import { Raycaster, Vector2, Vector3 } from 'three'
import { button, element, pressed } from '../panel.ts'
import { pick } from '../physical/contact.ts'
import type { Push } from '../physical/forces.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import type { Lens } from './lens.ts'

export function pushTool(
  lens: Lens,
  world: () => PhysicalWorld,
  pause: () => void,
  send: (push: Push) => boolean,
) {
  const screen = element('#screen'),
    stage = lens.renderer.domElement
  const tool = element('#forceTool'),
    arrow = element('#forceArrow'),
    mode = button('#pushMode')
  const magnitude = element<HTMLInputElement>('#pushN'),
    hold = element<HTMLInputElement>('#pushTicks')
  const hint = element('#forceHint')
  const instruction =
    'Drag from a moving body or loose object. Direction follows the screen. Distance has no effect.'
  let start:
    { id: number; x: number; y: number; hit: NonNullable<ReturnType<typeof pick>> } | undefined
  function clear() {
    if (start && stage.hasPointerCapture(start.id)) stage.releasePointerCapture(start.id)
    start = undefined
    arrow.hidden = true
    hint.textContent = instruction
  }
  function close() {
    clear()
    tool.hidden = true
    pressed(mode, false)
    screen.classList.remove('pushing')
    lens.controls.enabled = true
  }
  mode.onclick = () => {
    if (!tool.hidden) return close()
    pause()
    clear()
    tool.hidden = false
    pressed(mode, true)
    screen.classList.add('pushing')
    lens.controls.enabled = false
  }
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !tool.hidden) close()
  })
  stage.addEventListener('pointerdown', (e) => {
    if (tool.hidden || start || e.button !== 0) return
    e.preventDefault()
    clear()
    if (!magnitude.reportValidity() || !hold.reportValidity()) return
    stage.focus({ preventScroll: true })
    const rect = stage.getBoundingClientRect()
    const x = e.clientX - rect.left,
      y = e.clientY - rect.top
    const ray = new Raycaster()
    ray.setFromCamera(new Vector2((2 * x) / rect.width - 1, 1 - (2 * y) / rect.height), lens.camera)
    const hit = pick(world(), ray.ray.origin.toArray(), ray.ray.direction.toArray())
    if (!hit) {
      hint.textContent = 'No movable surface here. Check Colliders for obstructions.'
      return
    }
    start = { id: e.pointerId, x: e.clientX, y: e.clientY, hit }
    stage.setPointerCapture(e.pointerId)
    hint.textContent = hit.body + ' · Drag to set direction'
    arrow.style.left = x + 'px'
    arrow.style.top = y - 2 + 'px'
  })
  function direction(e: PointerEvent) {
    if (!start || start.id !== e.pointerId) return
    const dx = e.clientX - start.x,
      dy = e.clientY - start.y
    const distance = Math.hypot(dx, dy)
    arrow.hidden = distance < 6
    arrow.style.width = distance + 'px'
    arrow.style.transform = 'rotate(' + Math.atan2(dy, dx) + 'rad)'
    if (arrow.hidden) return
    return new Vector3(dx, -dy, 0)
      .normalize()
      .applyQuaternion(lens.camera.quaternion)
      .multiplyScalar(magnitude.valueAsNumber)
      .toArray()
  }
  stage.addEventListener('pointermove', direction)
  stage.addEventListener('pointerup', (e) => {
    if (!start || start.id !== e.pointerId) return
    const force = direction(e)
    if (!force) return clear()
    const { hit } = start
    start = undefined
    const duration = hold.valueAsNumber
    if (!send({ ...hit, force, duration })) {
      clear()
      hint.textContent = 'Check the force and hold values.'
      return
    }
    hint.textContent =
      hit.body +
      ' · Queued ' +
      magnitude.value +
      ' N for ' +
      duration +
      ' ticks. Press Play to apply.'
  })
  stage.addEventListener('lostpointercapture', (e) => {
    if (start?.id === e.pointerId) clear()
  })
  return { close }
}
