// The supplementary practice skin shares the approved day head. It has one
// bone per physical segment and extra skin-only frames across bending joints.
import { Bone, Box3, Quaternion, SkinnedMesh, Sphere, BufferGeometry, type Object3D } from 'three'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { v, type Rig } from '../motion/rig.ts'
import { sign, sides } from '../physical/schema.ts'
import type { PhysicalWorld } from '../physical/world.ts'

let template: Object3D | undefined
export function setPracticeModel(model: Object3D) {
  template = model
}
const cropped = new WeakMap<BufferGeometry, BufferGeometry>()
function portrait(piece: SkinnedMesh) {
  const mesh = piece.geometry
  if (cropped.has(mesh)) return cropped.get(mesh)!
  const ix = mesh.index!,
    attr = mesh.attributes,
    bones = piece.skeleton.bones
  const head = (i: number) => {
    const name = bones[attr.skinIndex.getX(i)].name
    if (piece.name === 'Porcelain' && attr.position.getY(i) < 1.436) return false
    return name === 'Head' || name === 'Neck' || name.startsWith('Earring_')
  }
  const indices: number[] = []
  for (let i = 0; i < ix.count; i += 3) {
    const a = ix.getX(i),
      b = ix.getX(i + 1),
      c = ix.getX(i + 2)
    if (head(a) && head(b) && head(c)) indices.push(a, b, c)
  }
  if (indices.length === ix.count) {
    cropped.set(mesh, mesh)
    return mesh
  }
  // The accessory subsets share the authored attributes and morph targets.
  // Never rewrite a pooled day figure's source indices.
  const geometry = new BufferGeometry()
  geometry.attributes = { ...mesh.attributes }
  geometry.morphAttributes = { ...mesh.morphAttributes }
  geometry.morphTargetsRelative = mesh.morphTargetsRelative
  geometry.setIndex(indices)
  cropped.set(mesh, geometry)
  return geometry
}
type Joint = {
  name: string
  mode: string
  bone: Bone
  bind: Quaternion
  current: Quaternion
  parent?: Joint
}
const wardrobe = new WeakMap<Rig, Practice>()
export class Practice {
  readonly suit: Object3D
  readonly joints = new Map<string, Joint>()
  readonly meshes: SkinnedMesh[] = []
  private originals = new Map<SkinnedMesh, BufferGeometry>()
  private enabled = false
  constructor(r: Rig, model: Object3D) {
    this.suit = clone(model)
    this.suit.name = 'PracticeSkin'
    this.suit.updateMatrixWorld(true)
    this.suit.traverse((o) => {
      if (o instanceof Bone) {
        const [mode, name] = o.name.match(/^(Half|Elbow)_(.+)$/)?.slice(1) ?? ['', o.name]
        const bind = o.getWorldQuaternion(new Quaternion())
        const joint = {
          bone: o,
          bind,
          current: new Quaternion(),
          name,
          mode,
          parent: this.joints.get(o.parent!.name),
        }
        this.joints.set(o.name, joint)
      }
      if (o instanceof SkinnedMesh) {
        const skeleton = this.meshes[0]?.skeleton
        if (skeleton && skeleton.bones.every((b, i) => o.skeleton.bones[i] === b))
          o.skeleton = skeleton
        o.boundingSphere = new Sphere(v(0, 0.86, 0), 1.43)
        o.boundingBox = new Box3(v(-1.2, -0.25, -1.15), v(1.2, 2.25, 1.15))
        this.meshes.push(o)
      }
    })
    const centre = this.joints.get('Hips')!.bone.getWorldPosition(v())
    this.suit.position.copy(r.origin('Hips')).sub(centre)
    r.group.add(this.suit)
    this.suit.visible = false
  }
  display(r: Rig, enabled: boolean) {
    if (this.enabled === enabled) return
    this.suit.visible = this.enabled = enabled
    for (const piece of r.pieces) {
      if (enabled) {
        this.originals.set(piece, piece.geometry)
        piece.geometry = portrait(piece)
        piece.visible = !!piece.geometry.index!.count
      } else {
        piece.geometry = this.originals.get(piece)!
        piece.visible = true
      }
    }
    if (!enabled) this.originals.clear()
  }
  pose(r: Rig, w: PhysicalWorld, actor: number) {
    const prefix = 'p' + actor + '_',
      temp = new Quaternion(),
      up = v(0, 1, 0)
    for (const part of this.meshes) {
      part.castShadow = r.pieces[0].castShadow
      part.receiveShadow = r.pieces[0].receiveShadow
    }
    for (const { name, mode, current, bone, bind, parent } of this.joints.values()) {
      current.fromArray(w.orientation(prefix + name))
      if (mode === 'Elbow' || (mode === 'Half' && name.startsWith('Forearm_'))) {
        const side = name.endsWith('_L') ? 'L' : 'R'
        current.multiply(
          temp.setFromAxisAngle(up, sign(side) * w.joint(prefix + 'pronate_' + side)),
        )
      }
      if (mode === 'Half') current.slerp(parent!.current, 0.5)
      // Strip the parent's actual pose and its Blender roll in that order.
      bone.quaternion.copy(current).multiply(bind)
      if (parent)
        bone.quaternion.premultiply(temp.copy(parent.current).multiply(parent.bind).invert())
    }
    for (const side of sides) {
      r.orient('Earring_' + side, this.joints.get('Head')!.current)
      // The existing contact shadow reads these two day-figure sockets.
      for (const [old, link] of [
        ['Thigh', 'Thigh'],
        ['Shin', 'Shin'],
        ['Foot', 'Foot'],
        ['Toe', 'Second'],
      ]) {
        const joint = link + '_' + side,
          point = v(...w.at(prefix + joint))
            .sub(r.group.position)
            .divideScalar(w.rigs[actor].scale)
        r.fit(old + '_' + side, point, this.joints.get(joint)!.current)
      }
    }
  }
}
export function practice(r: Rig, enabled: boolean) {
  let fit = wardrobe.get(r)
  if (enabled && !fit) {
    if (!template) throw Error('Missing practice rig')
    fit = new Practice(r, template)
    wardrobe.set(r, fit)
  }
  fit?.display(r, enabled)
  return enabled ? fit : undefined
}
