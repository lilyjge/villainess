// The solver supplies all joint frames. A different bind roll or segment
// length is an export convention, never a correction to a physical contact.
import { Quaternion, type Vector3, type BufferGeometry } from 'three'
import { Rig, rotation, v } from '../motion/rig.ts'
import { clamp } from '../core/plan.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import { digits } from '../physical/hand.ts'
import { practice } from './practice.ts'
import { eye } from '../physical/anatomy.ts'
import { seatLow, seatHigh, dropAt, seatBack } from '../world/posture.ts'
import { hz, sign, sides, xyz } from '../physical/schema.ts'

const down = v(0, -1, 0)
const palms = new WeakMap<BufferGeometry, BufferGeometry>()
const fingerPalms = new WeakMap<BufferGeometry, BufferGeometry>()
const fitted = new WeakMap<Rig, { geometry: BufferGeometry; detailed: boolean }>()
// The exported web between the fingers extends 67 mm below the wrist.
// Fit that part of the skin to the 54 mm palm, preserving wrist and fingertip
// frames. Share a local copy between bodies without altering the source GLB.
function fitPalm(r: Rig, detailed: boolean) {
  const previous = fitted.get(r)
  if (previous?.detailed === detailed) return
  const mesh = r.pieces.find((m) => m.name === 'Hands')
  if (!mesh) return
  const source = previous?.geometry ?? mesh.geometry
  fitted.set(r, { geometry: source, detailed })
  const cache = detailed ? fingerPalms : palms
  let adjusted = cache.get(source)
  if (!adjusted) {
    adjusted = source.clone()
    const { position, skinIndex, skinWeight } = adjusted.attributes
    const bones = mesh.skeleton.bones
    for (let i = 0; i < position.count; i++) {
      for (let j = 0; j < 4; j++) {
        const weight = skinWeight.getComponent(i, j)
        if (weight === 0) continue
        const name = bones[skinIndex.getComponent(i, j)].name
        if (name.startsWith('Thumb')) {
          // The coupled pad is about 2 mm fuller than the thumb in the
          // bind mesh. A separate thumb has its own narrower distal pad.
          const side = name.slice(-2)
          const from = r.origin('Thumb' + side)
          const axis = r
            .origin('ThumbTip' + side)
            .clone()
            .sub(from)
            .normalize()
          const vertex = v().fromBufferAttribute(position, i)
          const radial = vertex.clone().sub(from).projectOnPlane(axis)
          vertex.addScaledVector(radial, (detailed ? 0.05 : 0.18) * weight)
          position.setXYZ(i, vertex.x, vertex.y, vertex.z)
        }
        if (name !== 'Hand_L' && name !== 'Hand_R') continue
        const y = position.getY(i)
        position.setY(i, y + 0.013 * weight * clamp((r.origin(name).y - y) / 0.067))
      }
    }
    adjusted.computeVertexNormals()
    cache.set(source, adjusted)
  }
  mesh.geometry = adjusted
}
function alignment(r: Rig, joint: string, child: string) {
  return new Quaternion().setFromUnitVectors(
    r.origin(child).clone().sub(r.origin(joint)).normalize(),
    down,
  )
}
export function pose(r: Rig, w: PhysicalWorld, i: number) {
  const adult = w.fixture.people[i].anatomy === 'adult'
  const garment = practice(r, adult)
  if (!garment) fitPalm(r, !!w.fixture.people[i].fingers)
  const id = 'p' + i + '_',
    scale = w.rigs[i].scale
  const pos = (name: string) => v().fromArray(w.at(id + name))
  const rot = (name: string) => new Quaternion().fromArray(w.orientation(id + name))
  const root = pos('Hips'),
    hips = rot('Hips')
  r.group.quaternion.identity()
  r.group.scale.setScalar(scale)
  r.group.position.copy(root).addScaledVector(r.origin('Hips'), -scale)
  const model = (name: string) => pos(name).sub(r.group.position).divideScalar(scale)
  const shade = r.group.children[1]
  if (shade && shade.name !== 'PracticeSkin')
    shade.position.y = (0.003 - r.group.position.y) / scale
  r.hip(v(), hips)
  for (const name of ['Spine', 'Chest', 'Neck', 'Head']) r.fit(name, model(name), rot(name))
  const time = w.tick / hz + i * 2.1
  // The same two solved axes drive the fitted iris shapes and private lens.
  const yaw = adult || w.fixture.people[i].eyes ? w.joint(id + 'eyeYaw') : 0
  const pitch = adult || w.fixture.people[i].eyes ? w.joint(id + 'eyePitch') : 0
  r.expression('LookLeft', yaw / 0.63)
  r.expression('LookRight', -yaw / 0.63)
  r.expression('LookDown', pitch / 0.52)
  r.expression('LookUp', -pitch / 0.45)
  r.expression('Blink', clamp(1 - Math.abs((time % 4.32) - 2.97) * 12))
  r.expression(
    'MouthOpen',
    w.active(i).some((c) => c.kind === 'speak') ? 0.3 + 0.2 * Math.cos(time * 31) : 0,
  )
  if (garment) {
    garment.pose(r, w, i)
    r.grip.copy(pos('Hand_R'))
    return
  }
  // Reuse the gallery's seated pleats. Infer fabric weight from the
  // measured legs and pelvis so a cancelled or blocked sit follows the body.
  const seating =
    clamp((v(0, 1).applyQuaternion(hips).y - 0.75) * 5) *
    clamp(
      (pos('Shin_L')
        .add(pos('Shin_R'))
        .multiplyScalar(0.5)
        .sub(root)
        .applyQuaternion(hips.clone().invert()).z /
        scale -
        0.15) /
        0.16,
    )
  const height = clamp(root.y / scale - 0.101, seatLow, seatHigh)
  const drop = dropAt(height)
  const sit = seating * clamp((0.977 - root.y / scale) / drop)
  r.drape.pose(
    r.pieces,
    sit > 0 ? { drop: drop * sit, back: seatBack * sit, weight: sit, lean: 0, height } : undefined,
  )
  r.orient('Skirt', hips)
  for (const side of sides) {
    const k = '_' + side,
      dir = sign(side)
    const place = (name: string, q = rot(name + k)) => r.fit(name + k, model(name + k), q)
    const segment = (joint: string, child: string) =>
      place(joint, rot(joint + k).multiply(alignment(r, joint + k, child + k)))
    segment('Thigh', 'Shin')
    segment('Shin', 'Foot')
    place('Foot')
    place('Toe')
    const rel = pos('Foot' + k)
      .sub(root)
      .applyQuaternion(hips.clone().invert())
      .divideScalar(scale)
    const sweep = clamp(rel.z, -0.29, 0.29),
      spread = clamp(Math.abs(rel.x) - 0.082, 0, 0.2)
    r.orient(
      'Hem' + k,
      hips.clone().multiply(rotation(-0.84 * sweep * (1 - sit), 0, 0.75 * dir * spread)),
    )
    r.liftHem(
      'Hem' + k,
      (0.13 * Math.hypot(sweep, spread) +
        0.36 * clamp(rel.y + 0.896, 0, 0.12) +
        0.024 * clamp((0.977 - root.y / scale) / 0.05)) *
        (1 - sit) +
        0.008 * sit,
    )
    r.orient('Clavicle' + k, rot('Chest'))
    segment('UpperArm', 'Forearm')
    segment('Forearm', 'Hand')
    const wrist = model('Hand' + k),
      hand = rot('Hand' + k)
    // Gather the loose lining along the forearm as the hand rises. The
    // cuff is a separate branch of the rig and exerts no contact force.
    const raised = clamp((wrist.y - 0.91) / 0.18)
    const edge = wrist
      .clone()
      .lerp(model('Forearm' + k), 0.64 * raised)
      .add(v(0, 0.065, -0.054).applyQuaternion(hips).multiplyScalar(raised))
    r.fit('Cuff' + k, edge, rot('Forearm' + k).multiply(alignment(r, 'Forearm' + k, 'Hand' + k)))
    r.pieces[0].skeleton.getBoneByName('Cuff' + k)!.scale.setScalar(1 - 0.655 * raised)
    place('Hand', hand)
    // Four visible fingers share one driven pad. Opposite rotations on the
    // thumb and the fingers preserve the physical span when the grip opens.
    const along = (base: Vector3, delta: Vector3, q: Quaternion) =>
      delta.applyQuaternion(q).add(base)
    for (const [n, name] of digits.entries()) {
      if (w.fixture.people[i].fingers) {
        const from = name + k,
          to = name + 'Tip' + k
        const align = alignment(r, from, to)
        r.fit(from, model(from), rot(from).multiply(align))
        // The distal links in the day export are already curved. Align
        // their measured centrelines independently so a straight joint
        // really is straight before applying the simulated flexion.
        const slope = [0.18, 0.216, 0.27, 0.37, -0.145][n]
        const axis = v(-dir * slope, -1, name === 'Thumb' ? -0.16 : 0).normalize()
        const end = new Quaternion().setFromUnitVectors(axis, down).multiply(align)
        r.fit(to, model(to), rot(to).multiply(end))
        continue
      }
      const thumb = name === 'Thumb'
      const digit = (thumb ? 'Thumb' : 'Fingers') + k
      const q = rot(digit),
        pad = model(digit)
      const z = thumb ? -0.005 : 0.019 - n * 0.013
      const base = along(
        pad,
        v(dir * (thumb ? -0.002 : 0.0016 + n * 0.00062), thumb ? 0.011 : 0.003, z),
        q,
      )
      const end = along(
        pad,
        v(dir * (thumb ? -0.003 : 0.0016 + n * 0.00062), thumb ? -0.035 : -0.037, z),
        q,
      )
      const turn = q.multiply(alignment(r, name + k, name + 'Tip' + k))
      r.fit(name + k, base, turn)
      r.fit(name + 'Tip' + k, end, turn)
    }
    r.orient('Earring' + k, hips.clone().slerp(rot('Head'), 0.34))
  }
  r.world('Grip_R', r.grip)
}
// Compare the skinned skeleton, not an independent graphics placeholder,
// to the virtual eye site and to the moving wrist/sole frames.
export function alignmentError(r: Rig, w: PhysicalWorld, i: number) {
  const id = 'p' + i + '_'
  r.group.updateMatrixWorld(true)
  const garment = practice(r, w.fixture.people[i].anatomy === 'adult')
  const bone = (name: string) =>
    (garment?.joints.get(name)?.bone ?? r.pieces[0].skeleton.getBoneByName(name)!).getWorldPosition(
      v(),
    )
  const error = (name: string) => bone(name).distanceTo(v().fromArray(w.at(id + name)))
  const q = new Quaternion()
  const centre = r.socket('Head', v(...eye), q)
  return {
    head: error('Head'),
    eye: centre.distanceTo(v().fromArray(xyz(w.data.site_xpos, w.rigs[i].eye))),
    angle: q.angleTo(new Quaternion().fromArray(w.orientation(id + 'Head'))),
    wrists: Math.max(...sides.map((s) => error('Hand_' + s))),
    digits:
      garment || w.fixture.people[i].fingers
        ? Math.max(
            ...sides.flatMap((s) =>
              digits.flatMap((name) => [
                error(name + '_' + s),
                error(name + 'Tip_' + s),
                ...(garment ? [error(name + (name === 'Thumb' ? 'Ray' : 'Mid') + '_' + s)] : []),
              ]),
            ),
          )
        : 0,
    ankles: Math.max(...sides.map((s) => error('Foot_' + s))),
  }
}
