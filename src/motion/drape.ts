// Correctives derived from the original bind-space pleats. The portable
// skin stays untouched. Cache the two seated shapes per shared geometry
// and blend them separately on each body as it settles or rises.
import { Float32BufferAttribute, type BufferGeometry, type SkinnedMesh } from 'three'
import { ease, mix, clamp } from '../core/plan.ts'
import { dropAt, seatBack, seatLow, seatHigh, type Posture } from '../world/posture.ts'

// Stations from the hem to the sash. Offsets are in the sagittal plane
// through a seated person's feet. The far fold is supported by the bench
// under the thighs while the near fold passes across both knees.
function station(y: number, height: number) {
  // Bind height, front and back heights, centre along Z and depth scale.
  const delta = height - 0.45
  const p = [
    [0, 0, 0, -0.005, 0.85],
    [0.18, 0.18, 0.18, -0.022, 0.82],
    [0.33, 0.331, 0.31, -0.045, 0.8],
    [0.48, 0.474 + 0.32 * delta, 0.397 + 0.88 * delta, -0.067, 0.85],
    [0.57, 0.553 + 0.57 * delta, height - 0.008, -0.103, 1.01],
    [0.65, 0.593 + 0.74 * delta, height + 0.005, -0.167, 1.23],
    [0.76, height + 0.163, height + 0.011, -0.286, 1.34],
    [0.86, height + 0.166, height + 0.019, -0.401, 1.37],
    [0.95, height + 0.168, height + 0.078, -0.486, 1.15],
    [1.048, height + 0.194, height + 0.171, -seatBack, 1],
    [1.136, 1.136 - dropAt(height), 1.136 - dropAt(height), -seatBack, 1],
  ]
  const i = clamp(
    p.findIndex((k) => k[0] >= y),
    1,
    p.length - 1,
  )
  const a = p[i - 1],
    b = p[i]
  const u = clamp((y - a[0]) / (b[0] - a[0]))
  return {
    front: mix(a[1], b[1], u),
    rear: mix(a[2], b[2], u),
    z: mix(a[3], b[3], u),
    scale: mix(a[4], b[4], u),
  }
}

function shape(x: number, y: number, z: number, height: number) {
  if (y >= 1.115) return [0, 0, 0]
  const at = station(y, height)
  const angular = ease(
    0.5 + (0.49 * (z + 0.035 * ease((0.93 - y) / 0.67))) / (Math.hypot(0.88 * x, z) || 1),
  )
  const spread = ease((1.104 - y) / 0.225) * ease((y - 0.3) / 0.43)
  const yy = mix(at.rear, at.front, angular) + 0.085 * z * spread
  const zz =
    at.z + z * at.scale - (seatBack - 0.51) * ease((y - 0.25) / 0.4) * ease((1.048 - y) / 0.185)
  const level = mix(yy, Math.max(height + 0.002, yy), ease((-0.302 - zz) / 0.068))
  const weight = ease((1.115 - y) / 0.064)
  return [x * 0.12 * spread, weight * (level - y + dropAt(height)), weight * (zz - z + seatBack)]
}

const cache = new WeakMap<BufferGeometry, BufferGeometry | null>()
// The bent knees lead the pelvis in mid-descent. Allow the front folds
// to billow around both knees before the lap takes the weight.
function swing(x: number, y: number, z: number) {
  const shape = ease((y - 0.12) / 0.39) * ease((1.02 - y) / 0.35)
  const front = ease((z + 0.054) / 0.126)
  return [shape * x * 0.145, shape * front * 0.016, shape * front * 0.184]
}
function correct(mesh: SkinnedMesh) {
  const source = mesh.geometry
  if (cache.has(source)) return cache.get(source)
  const { position, skinIndex, skinWeight, normal } = source.attributes
  const names = mesh.skeleton.bones.map((b) => b.name)
  const affected: number[] = [],
    body: number[] = []
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) >= 1.12) continue
    let cloth = false,
      leg = false
    for (let j = 0; j < 4; j++) {
      if (skinWeight.getComponent(i, j) === 0) continue
      const bone = names[skinIndex.getComponent(i, j)]
      if (bone === 'Skirt' || bone.startsWith('Hem')) cloth = true
      if (/^(Thigh|Shin|Foot|Hips)/.test(bone)) leg = true
    }
    if (cloth) (leg ? body : affected).push(i)
  }
  if (!affected.length && !body.length) {
    cache.set(source, null)
    return null
  }
  const g = source.clone()
  // Hidden legs blend into the moving train during walking. When seated,
  // give the leg chain its full weight so the ankles stay inside the hem.
  const weights = g.attributes.skinWeight
  for (const i of body) {
    let sum = 0
    for (let j = 0; j < 4; j++) {
      const bone = names[skinIndex.getComponent(i, j)]
      if (bone === 'Skirt' || bone.startsWith('Hem')) weights.setComponent(i, j, 0)
      sum += weights.getComponent(i, j)
    }
    for (let j = 0; j < 4; j++) weights.setComponent(i, j, weights.getComponent(i, j) / sum)
  }
  if (affected.length) {
    if (g.morphAttributes.position?.length) throw Error('Expected a separate garment layer')
    g.morphTargetsRelative = true
    const offsets = [],
      changes = []
    for (const height of [seatLow, seatHigh, 0]) {
      const delta = new Float32BufferAttribute(new Float32Array(position.count * 3), 3)
      const surface = source.clone()
      const cloth = surface.attributes.position
      for (const i of affected) {
        const x = position.getX(i),
          y = position.getY(i),
          z = position.getZ(i)
        const [dx, dy, dz] = height ? shape(x, y, z, height) : swing(x, y, z)
        delta.setXYZ(i, dx, dy, dz)
        cloth.setXYZ(i, x + dx, y + dy, z + dz)
      }
      surface.computeVertexNormals()
      const n = surface.attributes.normal
      const change = new Float32BufferAttribute(new Float32Array(position.count * 3), 3)
      for (const i of affected) {
        change.setXYZ(
          i,
          n.getX(i) - normal.getX(i),
          n.getY(i) - normal.getY(i),
          n.getZ(i) - normal.getZ(i),
        )
      }
      offsets.push(delta)
      changes.push(change)
      surface.dispose()
    }
    g.morphAttributes.position = offsets
    g.morphAttributes.normal = changes
  }
  cache.set(source, g)
  return g
}

export class Drape {
  private parts: { mesh: SkinnedMesh; original: BufferGeometry; seated: BufferGeometry }[] = []
  private active = false
  private ready = false
  pose(pieces: SkinnedMesh[], posture?: Posture) {
    if (!this.ready && posture) {
      for (const mesh of pieces) {
        const seated = correct(mesh)
        if (seated) this.parts.push({ mesh, seated, original: mesh.geometry })
      }
      this.ready = true
    }
    if (this.active !== !!posture) {
      this.active = !!posture
      for (const { mesh, original, seated } of this.parts) {
        mesh.geometry = posture ? seated : original
        if (!original.morphAttributes.position?.length && seated.morphAttributes.position?.length) {
          mesh.morphTargetInfluences = undefined
          mesh.morphTargetDictionary = undefined
          mesh.updateMorphTargets()
        }
      }
    }
    if (posture) {
      const high = clamp((posture.height - seatLow) / (seatHigh - seatLow))
      for (const { mesh, original } of this.parts) {
        if (original.morphAttributes.position?.length || !mesh.morphTargetInfluences) continue
        mesh.morphTargetInfluences[0] = posture.weight * (1 - high)
        mesh.morphTargetInfluences[1] = posture.weight * high
        mesh.morphTargetInfluences[2] = 2.5 * Math.sqrt(posture.weight) * (1 - posture.weight)
      }
    }
  }
}
