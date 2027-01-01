import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Triangle, type SkinnedMesh, type Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { Rig, v } from '../src/motion/rig.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { adult } from '../src/physical/human/body.ts'
import { angles, opposition, curl } from '../src/content/anatomy.ts'
import { pose, alignmentError } from '../src/lab/pose.ts'
import { practice, setPracticeModel } from '../src/lab/practice.ts'

async function glb(filename: string) {
  const b = await readFile('public/models/' + filename + '.glb')
  const loader = new GLTFLoader().register(() => ({
    name: 'GeometryOnly',
    loadTexture: () => Promise.resolve(null),
  }))
  return (await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')).scene
}
const model = await glb('consort-day')
setPracticeModel(await glb('practice'))

function posed(
  r: Rig,
  sample: Record<string, number>,
  inspect: (w: PhysicalWorld) => void,
  scale = 1,
) {
  const w = new PhysicalWorld({
    name: 'Practice',
    people: [adult({ scale, yaw: 0.36, x: 0.1, z: -0.2 })],
  })
  try {
    for (const [joint, value] of Object.entries(angles(sample)))
      assert(
        w.request(0, { kind: 'joint', joint, value, mode: 'position', duration: 100, fade: 40 }),
      )
    w.advance(65)
    pose(r, w, 0)
    for (const [name, error] of Object.entries(alignmentError(r, w, 0)))
      assert(error < 2e-6, name + ' ' + error)
    inspect(w)
  } finally {
    w.free()
  }
}
function vertices(mesh: SkinnedMesh) {
  const points = mesh.geometry.attributes.position
  return Array.from({ length: points.count }, (_, i) =>
    mesh.localToWorld(mesh.getVertexPosition(i, v())),
  )
}

// Check every involved skin surface against deformed triangles. Comparing
// only the joint origins cannot detect a missing or displaced pad.
function surfaceGap(mesh: SkinnedMesh, points: Vector3[], contact: Vector3, segments: string[]) {
  const index = mesh.geometry.index!,
    skin = mesh.geometry.attributes.skinIndex
  const tri = new Triangle(),
    near = v(),
    gap = segments.map(() => Infinity)
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i)
    if (points[a].distanceToSquared(contact) > 0.03 ** 2) continue
    const group = mesh.skeleton.bones[skin.getX(a)].name.replace(/^Half_/, '')
    const k = segments.indexOf('p0_' + group)
    if (k < 0) continue
    tri.set(points[a], points[index.getX(i + 1)], points[index.getX(i + 2)])
    tri.closestPointToPoint(contact, near)
    gap[k] = Math.min(gap[k], contact.distanceTo(near))
  }
  return gap
}
test('deformed pads meet the solver contact on each surface of both hands', () => {
  const r = new Rig(model)
  for (const [name, sample] of Object.entries({ ...opposition, fold: { ...curl, littleCup: 11 } }))
    posed(r, sample, (w) => {
      const mesh = practice(r, true)!.meshes.find((m) => m.name === 'Palms')!
      const points = vertices(mesh)
      let count = 0
      for (const h of w.impacts) {
        const segments = [h.a, h.b].map((g) => w.names[w.model.geom_bodyid[g]])
        if (!segments.some((s) => s.includes('Tip_'))) continue
        const gap = surfaceGap(mesh, points, v(...h.point), segments)
        assert(Math.max(...gap) < 0.001, segments.join(' / ') + ' ' + gap.join(' '))
        count++
      }
      assert.equal(count, name === 'fold' ? 8 : 2)
    })
})

test('each index pad stays on its contact while pressing a small external object', () => {
  const r = new Rig(model)
  for (const shape of ['sphere', undefined] as const) {
    const w = new PhysicalWorld({
      name: 'Loaded pads',
      people: [adult()],
      objects: [0.188, -0.188].map((x) => ({
        at: [x, 0.703, 0.049],
        size: [0.009, 0.009, 0.009],
        fixed: true,
        shape,
      })),
    })
    try {
      w.advance(6)
      for (const [joint, value] of Object.entries(
        angles({ index: 46, indexPIP: 42, indexTip: 25 }),
      ))
        assert(
          w.request(0, { kind: 'joint', mode: 'position', joint, value, fade: 48, duration: 160 }),
        )
      // During the approach, just after the ramp, and after settling.
      for (const elapsed of [44, 50, 60]) {
        w.advance(6 + elapsed - w.tick)
        pose(r, w, 0)
        // In the viewer the renderer propagates the new bone transforms.
        r.group.updateMatrixWorld(true)
        const mesh = practice(r, true)!.meshes.find((m) => m.name === 'Palms')!
        const points = vertices(mesh)
        const loaded = new Set<string>()
        for (const hit of w.impacts) {
          const pair = [hit.a, hit.b].map((g) => w.names[w.model.geom_bodyid[g]])
          const pad = pair.find((name) => name.startsWith('p0_IndexTip_'))
          if (!pad || !pair.some((name) => !name.startsWith('p0_')) || hit.peak < 1) continue
          const [gap] = surfaceGap(mesh, points, v(...hit.point), [pad])
          assert(gap < 0.0005, [pad, elapsed, gap].join(' '))
          loaded.add(pad)
        }
        assert.deepEqual(loaded, new Set(['p0_IndexTip_L', 'p0_IndexTip_R']))
      }
    } finally {
      w.free()
    }
  }
})

test('the skinned whole body follows every solved link and rests on the floor through changes of scale', () => {
  const r = new Rig(model)
  const samples = [
    {},
    { shrug: 18, protract: 8, scapula: 30, spread: 98 },
    { hallux: -45, second: -23 },
    { wrist: 67, deviate: 6, elbow: 99, pronate: 65 },
    { wrist: -59, elbow: 119, pronate: -68 },
  ]
  for (const [index, sample] of samples.entries())
    posed(
      r,
      sample as Record<string, number>,
      (w) => {
        const fit = practice(r, true)!
        assert(!r.pieces.find((m) => m.name === 'Hands')!.visible)
        assert(r.pieces.find((m) => m.name === 'Ink')!.visible)
        for (const [n, { mode, bone }] of fit.joints) {
          if (mode) continue
          assert(bone.getWorldPosition(v()).distanceTo(v(...w.at('p0_' + n))) < 2e-6, n)
        }
        for (const part of fit.meshes) {
          const points = vertices(part)
          assert(points.every((p) => Number.isFinite(p.lengthSq())))
          if (part.name === 'Tabi') {
            const floor = Math.min(...points.map((p) => p.y))
            assert(Math.abs(floor) < 0.0005, 'ground ' + floor)
          }
        }
      },
      [1, 0.92, 1.1, 0.95, 1.05][index],
    )
})
test('pooled figures can return to the day rig without sharing the practice skin', () => {
  const r = new Rig(model),
    other = new Rig(model)
  const original = r.pieces.find((m) => m.name === 'MoonSilk')!.geometry
  const legacy = new PhysicalWorld({ name: 'Original', people: [{ x: 0, z: 0, fingers: true }] })
  try {
    posed(r, opposition.Index, () => {})
    const suit = practice(r, true)!
    assert(suit.suit.visible)
    assert(other.pieces.every((m) => m.visible))
    pose(r, legacy, 0)
    assert(!suit.suit.visible)
    assert(r.pieces.every((m) => m.visible))
    assert.equal(r.pieces.find((m) => m.name === 'MoonSilk')!.geometry, original)
    posed(r, opposition.Little, () => assert(suit.suit.visible))
    posed(other, opposition.Middle, () =>
      assert.notEqual(
        practice(other, true)!.joints.get('Hand_L')!.bone,
        suit.joints.get('Hand_L')!.bone,
      ),
    )
  } finally {
    legacy.free()
  }
})
