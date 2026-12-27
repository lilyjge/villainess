// Spectator only. One renderer draws all engines with the same camera.
import * as T from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import {
  height,
  hz,
  length,
  pad,
  room,
  setup,
  size,
  thickness,
  top,
  type Trial,
} from './fixture.ts'
import type { Sample } from './run.ts'

export function stage() {
  const renderer = new T.WebGLRenderer({ antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  const scene = new T.Scene()
  scene.background = new T.Color(0xe3dfd3)
  const camera = new T.OrthographicCamera()
  const light = new T.DirectionalLight(0xfff3d9, 2.3)
  light.position.set(-1, 3, 1)
  light.castShadow = true
  light.shadow.mapSize.set(1024, 1024)
  Object.assign(light.shadow.camera, { left: -1, right: 1, top: 1, bottom: -1, near: 0.1, far: 6 })
  light.shadow.normalBias = 0.001
  light.target.position.set(0.1, 0.85, 0.3)
  scene.add(light, light.target, new T.HemisphereLight(0xfffcf5, 0xffdfba, 1.85))

  const jade = 0x287567,
    iron = 0x273846,
    gold = 0xcd9143,
    cream = 0xffeac5
  function mesh(
    parent: T.Object3D,
    shape: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const object = new T.Mesh(
      shape,
      new T.MeshStandardMaterial({
        color,
        roughness: 0.57,
        metalness: color === gold ? 0.36 : 0.04,
      }),
    )
    object.castShadow = object.receiveShadow = true
    object.position.set(x, y, z)
    parent.add(object)
    return object
  }
  function box(
    parent: T.Object3D,
    d: readonly number[],
    color: number,
    x: number,
    y: number,
    z: number,
    r = 0,
  ) {
    const shape = r ? new RoundedBoxGeometry(d[0], d[1], d[2], 3, r) : new T.BoxGeometry(...d)
    return mesh(parent, shape, color, x, y, z)
  }
  const floor = room[0],
    desk = room[1]
  box(scene, floor.size, 0x8b9796, 0, floor.at[1], 0)
  box(scene, desk.size, 0xcaa77a, desk.at[0], desk.at[1], desk.at[2], 0.005)
  for (let i = -6; i <= 13; i++) {
    box(scene, [0.0007, 0.0002, 0.8], 0xad895d, i / 10, top, 0.47)
    for (let j = 0; j < 5; j++)
      box(scene, [0.002, 0.0002, j ? 0.009 : 0.021], iron, i / 10 + j * 0.02, top + 0.0002, 0.084)
  }
  for (let i = 1; i <= 8; i++) box(scene, [1.99, 0.0002, 0.0007], 0xad895d, 0.35, top, i / 10)
  const post = box(scene, [0.078, 0.758, 0.076], iron, 0, 0.379, 0, 0.006)
  for (const x of [-0.4, 0.4]) box(scene, [0.072, 0.7, 0.072], 0x88572f, x, 0.35, 0.15)
  const rail = box(scene, [1, 0.038, 0.072], iron, 0, height - 0.066, 0, 0.004)
  const hub = new T.Group(),
    arm = new T.Group(),
    block = new T.Group()
  scene.add(arm, hub, block)
  box(hub, [0.124, 0.052, 0.098], iron, 0, -0.038, 0, 0.008)
  mesh(hub, new T.CylinderGeometry(0.044, 0.044, 0.065, 48), gold, 0, 0, 0)
  mesh(hub, new T.CylinderGeometry(0.029, 0.029, 0.01, 48), iron, 0, 0.034, 0)
  box(hub, [0.022, 0.002, 0.004], cream, 0, 0.039, 0)
  box(arm, [thickness, thickness, length], iron, 0, 0, length / 2, 0.004)
  box(arm, [0.005, 0.001, length - 0.11], gold, 0, thickness / 2, 0.226)
  for (const z of [0.067, length - 0.061]) box(arm, [0.039, 0.039, 0.013], gold, 0, 0, z, 0.002)
  const ball = mesh(scene, new T.SphereGeometry(pad, 48, 32), gold, 0, 0, 0)
  const load = box(block, size, jade, 0, 0, 0, 0.003)
  for (const side of [-1, 1]) {
    box(block, [0.141, 0.001, 0.009], cream, 0, 0.0603, 0.076 * side)
    box(block, [0.001, 0.119, 0.009], cream, 0.07 * side, 0, 0.076)
  }
  mesh(block, new T.CylinderGeometry(0.02, 0.02, 0.001, 48), gold, 0, 0.0603, -0.024)
  const marker = box(scene, [size[0], 0.0003, size[2]], 0xad865b, 0, top + 0.0001, 0)
  const mast = box(scene, [0.044, 1.45, 0.044], iron, -0.09, 0.725, -0.18)
  const bracket = box(scene, [0.036, 0.035, 0.2], iron, -0.09, 1.45, -0.09)
  const axle = box(scene, [0.12, 0.035, 0.035], gold, -0.05, 1.45, 0)
  return (canvas: HTMLCanvasElement, t: Trial, s: Sample, view: string) => {
    const cfg = setup(t)
    const ratio = 2
    const w = Math.round(canvas.clientWidth * ratio),
      h = Math.round(canvas.clientHeight * ratio)
    if (!w || !h) return
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w
      canvas.height = h
    }
    if (renderer.domElement.width !== w || renderer.domElement.height !== h)
      renderer.setSize(w, h, false)
    const centre = t.pendulum
      ? new T.Vector3(0, 1.22, 0)
      : t.drop
        ? new T.Vector3(0.21, 1.05, cfg.z)
        : new T.Vector3(t.mobile ? 0 : 0.09, height, 0.25)
    const direction = t.pendulum
      ? [1, 0.1, 0.13]
      : view === 'Plan'
        ? [0, 1, 0.0001]
        : view === 'Side'
          ? [0.18, 0.26, 1]
          : t.drop
            ? [-0.48, 0.48, 1]
            : [-0.34, 0.99, 1]
    camera.position.copy(centre).add(new T.Vector3(...direction))
    camera.lookAt(centre)
    const span = Math.max(
      t.drop ? 0.84 : t.pendulum ? 0.69 : view === 'Plan' ? 0.76 : 0.62,
      ((t.mobile ? 1.12 : 0.88) * h) / w,
    )
    Object.assign(camera, {
      left: (-span * w) / h / 2,
      right: (span * w) / h / 2,
      top: span / 2,
      bottom: -span / 2,
    })
    camera.updateProjectionMatrix()
    block.visible = !t.pendulum && s.time <= (t.remove ?? Infinity) / hz
    marker.visible = block.visible && !t.stop
    marker.position.set(cfg.x, top + 0.0001, cfg.z)
    load.material.color.setHex(t.stop ? 0xb54832 : jade)
    block.position.set(s.x, s.y, s.z)
    block.quaternion.fromArray(s.rotation)
    rail.visible = !!t.mobile
    post.visible = !t.drop && !t.pendulum
    mast.visible = bracket.visible = axle.visible = !!t.pendulum
    hub.visible = ball.visible = !t.pendulum && !t.drop
    arm.visible = !t.drop
    hub.position.set(s.base, cfg.pivot, 0)
    arm.position.copy(hub.position)
    arm.rotation.set(t.pendulum ? Math.PI / 2 + s.q : 0, t.pendulum ? 0 : s.q, 0)
    ball.position.set(s.tipX, height, s.tipZ)
    renderer.render(scene, camera)
    canvas.getContext('2d')!.drawImage(renderer.domElement, 0, 0)
  }
}
