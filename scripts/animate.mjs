// Bake the same poses used for live browser control into portable, in-place
// glTF clips. The live file stays rig-only to avoid downloading unused tracks.
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { AnimationMixer, LoopOnce, Quaternion, Vector3 } from 'three'
import { validateBytes } from 'gltf-validator'
import { Actor, durations, speed, stanceLength, tau } from '../src/study/actor.ts'
import { atStand, ease, hook } from '../src/study/plan.ts'
import { Rig } from '../src/motion/rig.ts'
import { animate } from '../src/motion/animate.ts'
import { readModel, sampleScene, pack, animatedPath } from './model.mjs'

const source = await readModel()
const { spec } = source
const actorScene = await sampleScene(source)
const rig = new Rig(actorScene.scene)
const nodes = spec.nodes
const parts = [source.bin]
let size = source.bin.length
// Blender groups meshes under the untransformed armature. Lift just these
// identity nodes to scene level, leaving joint ancestry and skinning intact.
const root = spec.scenes[spec.scene].nodes
for (const id of [...root]) {
  const parent = nodes[id]
  if (!parent.children || parent.matrix || parent.rotation || parent.translation || parent.scale)
    continue
  const meshes = parent.children.filter((n) => nodes[n].skin !== undefined)
  parent.children = parent.children.filter((n) => !meshes.includes(n))
  root.push(...meshes)
}

function floats(values, type, input = false) {
  const data = new Float32Array(values)
  assert(data.every(Number.isFinite))
  const bytes = Buffer.from(data.buffer)
  const bufferView =
    spec.bufferViews.push({ buffer: 0, byteLength: bytes.length, byteOffset: size }) - 1
  parts.push(bytes)
  size += bytes.length
  const count = data.length / { SCALAR: 1, VEC3: 3, VEC4: 4 }[type]
  const range = input ? { min: [data[0]], max: [data.at(-1)] } : {}
  return spec.accessors.push({ bufferView, componentType: 5126, count, type, ...range }) - 1
}

const bindings = []
for (const [node, definition] of nodes.entries()) {
  const obj = rig.group.getObjectByName(definition.name)
  if (!obj) continue
  function channel(path, type, read) {
    bindings.push({ node, path, type, read, bind: read() })
  }
  if (obj.isBone) {
    channel('rotation', 'VEC4', () => obj.quaternion.toArray())
    if (obj.name === 'Hips' || obj.name.startsWith('Hem_'))
      channel('translation', 'VEC3', () => obj.position.toArray())
  }
  if (obj.morphTargetInfluences?.length)
    channel('weights', 'SCALAR', () => obj.morphTargetInfluences.slice())
}

const cycle = (2 * stanceLength) / speed
const list = [
  { name: 'Idle', seconds: 6.6, loop: true },
  { name: 'Walk', seconds: cycle, loop: true, walk: true },
  { name: 'Listen', seconds: durations.listen, cue: 'listen' },
  { name: 'Bow', seconds: durations.bow, cue: 'bow' },
  { name: 'Take', seconds: durations.take, cue: 'take', exchange: true },
  { name: 'Carry', seconds: 6.6, loop: true, held: true },
  { name: 'WalkCarrying', seconds: cycle, loop: true, held: true, walk: true },
  { name: 'Return', seconds: durations.return, cue: 'return', exchange: true },
]

function pose(def, u) {
  const actor = new Actor()
  const t = u * def.seconds
  actor.time = t
  actor.yaw = 0
  if (def.held) {
    actor.carrying = true
    actor.composure = 0
  }
  if (def.walk) {
    actor.stride = tau * u
    actor.time = 0.7 + 0.15 * Math.sin(actor.stride)
    actor.motion = 1
    actor.composure = 0
  }
  if (def.cue) {
    actor.cue = def.cue
    actor.progress = u
  }
  if (def.exchange) {
    Object.assign(actor, atStand)
    actor.yaw = Math.PI
    actor.carrying = (def.cue === 'take') === u >= 0.54
    actor.composure = def.cue === 'take' ? 1 - ease(u / 0.28) : ease((u - 0.74) / 0.26)
  }
  return animate(rig, actor)
}

function blend(frame, goal, t, rotate) {
  if (!t) return frame
  if (rotate)
    return new Quaternion().fromArray(frame).slerp(new Quaternion().fromArray(goal), t).toArray()
  return frame.map((v, i) => v + (goal[i] - v) * t)
}

function bake(def) {
  const frames = def.walk ? 32 : Math.ceil(def.seconds * 30)
  const times = Array.from({ length: frames + 1 }, (_, i) => (i * def.seconds) / frames)
  const input = floats(times, 'SCALAR', true)
  const samples = bindings.map(() => [])
  const animation = {
    name: def.name,
    samplers: [],
    channels: [],
    extras: {
      loop: def.loop || false,
      ...(def.walk ? { metersPerSecond: speed, strideMeters: 2 * stanceLength } : {}),
      ...(def.exchange ? { attachNode: 'Grip_R', contactSeconds: def.seconds * 0.54 } : {}),
    },
  }
  for (let f = 0; f <= frames; f++) {
    const u = f / frames
    pose(def, u)
    for (const [i, b] of bindings.entries()) {
      const track = samples[i]
      const v = b.read()
      // Finish a breathing cycle at the identical starting pose.
      const k = def.loop && !def.walk ? ease((u - 0.84) / 0.16) : 0
      const value = blend(v, track[0], k, b.path === 'rotation')
      if (b.path === 'rotation' && track.length) {
        const previous = track.at(-1)
        if (value.reduce((dot, n, j) => dot + n * previous[j], 0) < 0)
          for (let j = 0; j < 4; j++) value[j] = -value[j]
      }
      track.push(value)
    }
  }
  for (const [i, b] of bindings.entries()) {
    const samplesForNode = samples[i]
    if (samplesForNode.every((v) => v.every((x, j) => Math.abs(x - b.bind[j]) < 1e-6))) continue
    const output = floats(samplesForNode.flat(), b.type)
    const sampler = animation.samplers.push({ input, output, interpolation: 'LINEAR' }) - 1
    animation.channels.push({ sampler, target: { node: b.node, path: b.path } })
  }
  return animation
}

spec.animations = list.map(bake)
spec.buffers[0].byteLength = size
const bin = Buffer.concat(parts)
const output = pack(spec, bin)
const report = await validateBytes(output)
const { issues } = report
assert.equal(issues.numErrors, 0, JSON.stringify(issues.messages.filter((x) => !x.severity)))
assert.equal(issues.numWarnings, 0, JSON.stringify(issues.messages.filter((x) => x.severity === 1)))
const { scene, animations } = await sampleScene({ spec, bin })
assert.deepEqual(
  animations.map((a) => a.name),
  list.map((x) => x.name),
)

for (const [i, clip] of animations.entries()) {
  const def = list[i]
  const mixer = new AnimationMixer(scene)
  const action = mixer.clipAction(clip)
  action.setLoop(LoopOnce, 1)
  action.clampWhenFinished = true
  action.play()
  for (const u of [0.08, 0.31, 0.54, 0.72, 0.98]) {
    mixer.setTime(u * clip.duration)
    scene.updateMatrixWorld(true)
    pose(def, u)
    // Verify independently decoded local rotations and deformed hand position.
    for (const name of ['Head', 'Hand_R', 'Cuff_L', 'Foot_L', 'Hem_R']) {
      const got = scene.getObjectByName(name).quaternion
      const expected = rig.group.getObjectByName(name).quaternion
      assert(got.angleTo(expected) < 0.06, def.name + ' / ' + name + ' differs at ' + u)
    }
    if (def.exchange && u === 0.54) {
      const local = scene.getObjectByName('Grip_R').getWorldPosition(new Vector3())
      const point = local
        .applyAxisAngle(new Vector3(0, 1, 0), Math.PI)
        .add(new Vector3(atStand.x, 0, atStand.z))
      assert(point.distanceTo(hook) < 0.002, def.name + ' missed the cord')
    }
  }
  mixer.stopAllAction()
  mixer.uncacheRoot(scene)
}
await mkdir('output/protagonist', { recursive: true })
await writeFile(animatedPath, output)
console.log(animatedPath, output.length + ' bytes')
console.table(
  spec.animations.map((a, i) => ({
    clip: a.name,
    seconds: +list[i].seconds.toFixed(3),
    channels: a.channels.length,
  })),
)
console.log(
  'Khronos validation passed with no errors or warnings. Three.js played and sampled all clips.',
)
