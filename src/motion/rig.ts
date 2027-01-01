import {
  Bone,
  Box3,
  Euler,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SkinnedMesh,
  Sphere,
  Vector3,
} from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Drape } from './drape.ts'
import { clamp } from '../core/plan.ts'

export const v = (x = 0, y = 0, z = 0) => new Vector3(x, y, z)
const tmp = new Quaternion(),
  angles = new Euler()
interface Joint {
  bone: Bone
  origin: Vector3
  local: Vector3
  rest: Quaternion
  bind: Quaternion
  point: Vector3
  rotation: Quaternion
  parent: Joint | null
  offset?: Vector3
}
export function rotation(x = 0, y = 0, z = 0) {
  return new Quaternion().setFromEuler(angles.set(x, y, z, 'YXZ'))
}

type Influence = { weights: number[]; index: number }
export class Rig {
  readonly drape = new Drape()
  private readonly joints = new Map<string, Joint>()
  private readonly morphs = new Map<string, Influence[]>()
  private readonly fabrics = new Map<MeshStandardMaterial, MeshStandardMaterial>()
  readonly group = new Group()
  readonly grip = v()
  readonly pieces: SkinnedMesh[] = []
  constructor(model: Object3D, shadow = true) {
    const obj = clone(model)
    this.group.add(obj)
    this.group.updateMatrixWorld()
    obj.traverse((o) => {
      if (o instanceof Bone) {
        const origin = o.getWorldPosition(v()),
          rest = o.getWorldQuaternion(new Quaternion())
        this.joints.set(o.name, {
          bone: o,
          origin,
          bind: o.quaternion.clone(),
          local: o.position.clone(),
          rest,
          rotation: new Quaternion(),
          point: origin.clone(),
          parent: this.joints.get(o.parent!.name) ?? null,
        })
      }
      if (o instanceof SkinnedMesh) {
        this.pieces.push(o)
        const source = o.material
        if (source instanceof MeshStandardMaterial && source.name === 'Fabric') {
          if (!this.fabrics.has(source)) {
            const tint = source.clone()
            lightFigure(tint)
            this.fabrics.set(source, tint)
          }
          o.material = this.fabrics.get(source)!
        }
        o.castShadow = shadow
        o.receiveShadow = false
        o.boundingSphere = new Sphere(v(0, 0.93, 0), 1.25)
        o.boundingBox = new Box3(v(-0.79, -0.04, -0.73), v(0.79, 1.93, 0.9))
        o.morphTargetInfluences?.fill(0)
        for (const [name, index] of Object.entries(o.morphTargetDictionary ?? {})) {
          const entries = this.morphs.get(name) ?? []
          entries.push({ weights: o.morphTargetInfluences!, index })
          this.morphs.set(name, entries)
        }
      }
    })
    // All parts with the same ordered joint list share one GPU bone texture.
    const skin = this.pieces[0]?.skeleton
    if (!skin) throw new Error('Consort export has no skin')
    for (const o of this.pieces) {
      if (
        o.skeleton.bones.length === skin.bones.length &&
        o.skeleton.bones.every((bone: Bone, i: number) => bone === skin.bones[i])
      )
        o.skeleton = skin
    }
    for (const n of ['Head', 'Chest', 'Spine', 'Skirt', 'Grip_R', 'Hips'])
      if (!this.joints.has(n)) throw new Error('Missing joint in character export: ' + n)
  }
  dye(color: number) {
    for (const [source, fabric] of this.fabrics) fabric.color.setHex(color).multiply(source.color)
  }
  // Rotations are absolute changes from the bind pose in the actor's axes.
  // Apply the inverse parent frame once, so bone roll and mirrored chains work alike.
  private set(j: Joint, delta: Quaternion) {
    const p = j.parent
    j.rotation.copy(delta)
    if (p) {
      j.point.copy(j.origin).sub(p.origin).applyQuaternion(p.rotation).add(p.point)
      tmp.copy(p.rotation).multiply(p.rest).invert()
    } else tmp.identity()
    j.bone.quaternion.copy(tmp).multiply(delta).multiply(j.rest)
  }
  inherit(name: string) {
    const joint = this.joints.get(name)!
    joint.bone.quaternion.copy(joint.bind)
    joint.rotation.copy(joint.parent!.rotation)
  }
  orient(name: string, delta: Quaternion) {
    this.set(this.joints.get(name)!, delta)
  }
  rotate(name: string, x = 0, y = 0, z = 0) {
    this.orient(name, rotation(x, y, z))
  }
  // Adapt the exported bind lengths to a measured segment at runtime.
  // Apply once in parent space, leaving the source skeleton untouched.
  fit(name: string, point: Vector3, delta: Quaternion) {
    const j = this.joints.get(name)!,
      p = j.parent!
    this.set(j, delta)
    const shift = (j.offset ??= v()).copy(point).sub(j.point)
    tmp.copy(p.rotation).multiply(p.rest).invert()
    j.bone.position.copy(shift).applyQuaternion(tmp).add(j.local)
    j.point.copy(point)
  }
  at(name: string) {
    const j = this.joints.get(name)!,
      p = j.parent
    if (p) {
      j.point.copy(j.origin).sub(p.origin).applyQuaternion(p.rotation).add(p.point)
      if (j.offset) j.point.add(j.offset)
    }
    return j.point
  }
  origin(name: string) {
    return this.joints.get(name)!.origin
  }
  liftHem(name: string, height: number) {
    const joint = this.joints.get(name)!,
      p = joint.parent!
    tmp.copy(p.rotation).multiply(p.rest).invert()
    joint.bone.position.set(0, height, 0).applyQuaternion(tmp).add(joint.local)
    joint.point.y += height
  }
  hip(offset: Vector3, turn: Quaternion) {
    const j = this.joints.get('Hips')!
    this.set(j, turn)
    j.point.add(offset)
    j.bone.position.copy(j.point)
  }
  expression(name: string, strength: number) {
    const entries = this.morphs.get(name)
    if (entries) for (const m of entries) m.weights[m.index] = clamp(strength)
  }
  // Analytic two-link inverse kinematics with an explicit elbow/knee pole.
  // Constrain the target to the reachable annulus and never stretch the mesh.
  solve(base: string, middle: string, tip: string, target: Vector3, pole: Vector3) {
    const a = this.joints.get(base)!,
      b = this.joints.get(middle)!,
      c = this.joints.get(tip)!
    const start = this.at(base)
    const ab = b.origin.clone().sub(a.origin),
      bc = c.origin.clone().sub(b.origin)
    const axis = target.clone().sub(start)
    const r = ab.length(),
      s = bc.length(),
      d = clamp(axis.length(), Math.abs(r - s) + 0.00001, r + s - 0.00003)
    axis.normalize()
    const along = (r * r + d * d - s * s) / (2 * d)
    const arm = pole
      .addScaledVector(axis, -pole.dot(axis))
      .normalize()
      .multiplyScalar(Math.sqrt(Math.max(0, r * r - along * along)))
      .addScaledVector(axis, along)
    const fore = axis.multiplyScalar(d).sub(arm)
    const turn = new Quaternion().setFromUnitVectors(ab.normalize(), arm.normalize())
    this.set(a, turn)
    turn.setFromUnitVectors(bc.normalize(), fore.normalize())
    this.set(b, turn)
  }
  // World transform for a bind-space offset from a joint, independent of
  // Blender bone roll. Used for the midpoint between the eyes.
  socket(name: string, offset: Vector3, orientation: Quaternion) {
    orientation.copy(this.group.quaternion).multiply(this.joints.get(name)!.rotation)
    return offset.multiply(this.group.scale).applyQuaternion(orientation).add(this.world(name, v()))
  }
  world(name: string, result: Vector3) {
    return result
      .copy(this.at(name))
      .multiply(this.group.scale)
      .applyQuaternion(this.group.quaternion)
      .add(this.group.position)
  }
}

export async function loadModel(url: string) {
  const { scene } = await new GLTFLoader().loadAsync(url)
  let triangles = 0
  scene.traverse((obj) => {
    if (!(obj instanceof Mesh)) return
    triangles += (obj.geometry.index?.count ?? obj.geometry.attributes.position.count) / 3
    const m = obj.material
    if (m instanceof MeshStandardMaterial) lightFigure(m)
  })
  return { scene, triangles }
}

// Keep the facial planes readable under raking light. Blend the stage light
// with a soft, view-relative bounce using the artist's own painted colours.
function lightFigure(m: MeshStandardMaterial) {
  m.envMapIntensity = 0.52
  const skin = ['Skin', 'Face', 'Iris', 'Pearl'].includes(m.name)
  const bounce = skin ? 0.56 : m.name === 'Hair' ? 0.18 : 0.1
  m.customProgramCacheKey = () => String(bounce)
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `
      float softKey = dot(normal, normalize(vec3(-.38,.7,.78))) * .5 + .5;
      vec3 ambientTint = mix(vec3(.63,.53,.59),vec3(1.19,1.14,1.16),softKey);
      outgoingLight = mix(outgoingLight, diffuseColor.rgb * ambientTint, ${bounce.toFixed(2)});
      #include <opaque_fragment>`,
    )
  }
}
