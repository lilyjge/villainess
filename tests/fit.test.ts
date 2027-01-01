import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Quaternion, Vector3, type SkinnedMesh } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { alignmentError, pose } from '../src/lab/pose.ts'
import { Rig } from '../src/motion/rig.ts'
import { start, stature, walkTrial, slide, lift, sit, trayPass } from '../src/content/physical.ts'
import { clearance, dexterity } from '../src/content/manipulation.ts'
import { support } from '../src/physical/contact.ts'

// Exercise the real export in Node. Only the painted maps require a DOM.
const b = await readFile('public/models/consort-day.glb')
const loader = new GLTFLoader().register(() => ({
  name: 'SkipPaint',
  loadTexture: () => Promise.resolve(null),
}))
const { scene } = await loader.parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')
test('both scales meet one desk and the same physical and exported joint frames', () => {
  const rig = new Rig(scene)
  for (const [study, adapt] of [
    [stature(false), false],
    [stature(true), true],
    [clearance(true), true],
  ] as const) {
    const w = start(study)
    try {
      for (let tick = 0; tick <= 280; tick += 10) {
        if (tick) w.advance(10)
        for (const i of [0, 1]) {
          pose(rig, w, i)
          const metrics = alignmentError(rig, w, i)
          for (const [key, error] of Object.entries(metrics))
            assert(error < 0.000002, key + ' at ' + tick + ' is ' + error)
        }
      }
      assert(w.at('loose0')[1] > 1.16)
      assert.equal(w.at('loose1')[1] > 1.13, adapt)
      assert.equal(support(w, 1).includes('p1_Thumb_R'), adapt)
    } finally {
      w.free()
    }
  }
})
test('sample skinned cuffs, lining and shoes against the top and floor through motion', () => {
  const rig = new Rig(scene)
  const work: { mesh: SkinnedMesh; index: number; part: string }[] = []
  for (const mesh of rig.pieces) {
    const { skinIndex, skinWeight } = mesh.geometry.attributes
    for (let i = 0; i < skinIndex.count; i++) {
      const part = mesh.skeleton.bones[skinIndex.getX(i)].name.split('_')[0]
      if (['Cuff', 'Hem', 'Foot', 'Toe'].includes(part) && skinWeight.getX(i) > 0.4)
        work.push({ mesh, index: i, part })
    }
  }
  for (const name of ['Cuff', 'Hem', 'Foot', 'Toe']) assert(work.some((v) => v.part === name))
  const point = new Vector3()
  for (const s of [lift(), trayPass(), slide(true), walkTrial(), sit()]) {
    const w = start(s)
    try {
      const low: Record<string, number> = { Cuff: 1, Hem: 1, Foot: 1, Toe: 1 }
      for (let tick = 0; tick < s.duration; tick += 5) {
        if (tick) w.advance(5)
        pose(rig, w, 0)
        rig.group.updateMatrixWorld(true)
        for (const mesh of rig.pieces) mesh.skeleton.update()
        for (const { mesh, index, part } of work) {
          const { x, y, z } = mesh.getVertexPosition(index, point).applyMatrix4(mesh.matrixWorld)
          low[part] = Math.min(low[part], y)
          if (part === 'Cuff')
            for (const t of s.fixture.tables ?? []) {
              low[part] = Math.min(
                low[part],
                Math.max(
                  Math.abs(x - t.x) - t.width / 2,
                  Math.abs(z - t.z) - t.depth / 2,
                  y - t.y - t.height,
                ),
              )
            }
        }
      }
      const info = s.fixture.name + ' ' + JSON.stringify(low)
      assert(low.Cuff > 0.005 && low.Hem >= 0, info)
      for (const part of ['Foot', 'Toe']) assert(Math.abs(low[part]) < 0.002, info)
    } finally {
      w.free()
    }
  }
})

test('visible pads meet the free load while the palm and gathered cuff stay clear', () => {
  const rig = new Rig(scene)
  const point = new Vector3()
  const vertices: { mesh: SkinnedMesh; i: number; side: string; region: string }[] = []
  for (const mesh of rig.pieces) {
    const { skinIndex } = mesh.geometry.attributes
    for (let i = 0; i < skinIndex.count; i++) {
      const name = mesh.skeleton.bones[skinIndex.getX(i)].name
      const match = name.match(/^(Thumb|Index|Middle|Ring|Little|Cuff|Hand)(?:Tip)?_([LR])$/)
      if (!match) continue
      const region = ['Thumb', 'Hand', 'Cuff'].includes(match[1]) ? match[1] : 'Fingers'
      vertices.push({ mesh, i, side: match[2], region })
    }
  }
  for (const [study, ticks] of [
    [dexterity(), [190, 225, 260]],
    [dexterity('brush'), [220, 265, 309]],
    [dexterity('pair'), [220, 265]],
    [lift(), [175, 225, 260]],
    [lift('box'), [182, 280]],
    [trayPass(), [115, 201, 260]],
    [slide(true), [40, 65, 85]],
  ] as const) {
    const w = start(study)
    try {
      const [load] = study.fixture.objects!
      const surfaces = [{ ...load, at: [0, 0, 0] }, ...(load.pieces ?? [])]
      for (const tick of ticks) {
        w.advance(tick - w.tick)
        const origin = new Vector3(...w.at('loose0'))
        const inverse = new Quaternion().fromArray(w.orientation('loose0')).invert()
        const tray = !!load.pieces && study.fixture.people.length === 2,
          push = !!study.fixture.leaves
        const people = tray && tick === 201 ? [0, 1] : tray && tick > 201 ? [1] : [0]
        for (const actor of people) {
          pose(rig, w, actor)
          rig.group.updateMatrixWorld(true)
          rig.pieces.forEach((m) => m.skeleton.update())
          for (const hand of tray ? ['L', 'R'] : ['R']) {
            const low: Record<string, number> = { Thumb: 1, Fingers: 1, Hand: 1, Cuff: 1 }
            for (const { mesh, i, side, region } of vertices) {
              if (side !== hand) continue
              const p = mesh
                .getVertexPosition(i, point)
                .applyMatrix4(mesh.matrixWorld)
                .sub(origin)
                .applyQuaternion(inverse)
              for (const { at, size, shape } of surfaces) {
                const x = Math.abs(p.x - at[0]),
                  y = Math.abs(p.y - at[1]),
                  z = Math.abs(p.z - at[2])
                const radial =
                  shape === 'cylinder'
                    ? Math.hypot(x, z) - size[0] / 2
                    : Math.max(x - size[0] / 2, z - size[2] / 2)
                low[region] = Math.min(low[region], Math.max(radial, y - size[1] / 2))
              }
            }
            const info =
              study.fixture.name +
              ' at ' +
              tick +
              ' body ' +
              actor +
              hand +
              ' ' +
              JSON.stringify(low)
            assert(Math.abs(low.Thumb) < (push ? 0.005 : 0.003), info)
            if (!push) assert(Math.abs(low.Fingers) < 0.003, info)
            assert(low.Hand >= 0 && low.Cuff >= 0, info)
          }
        }
      }
    } finally {
      w.free()
    }
  }
})
