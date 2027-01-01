import assert from 'node:assert/strict'
import { test } from 'node:test'
import { InstancedMesh, Matrix4 } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import { Water } from '../src/lab/water.ts'
import type { PhysicalWorld } from '../src/physical/world.ts'
import type { Fluid } from '../src/physical/schema.ts'

function fixture(xs: number[]) {
  const fluid: Fluid = { points: xs.map((x) => [x, 0, 0]), spacing: 0.02, density: 1000 }
  const liquid = { ids: xs.map((_, i) => i + 1), fluid }
  const xpos = new Float64Array([0, 0, 0, ...fluid.points.flat()])
  const water = new Water(fluid, false)
  const draw = () => {
    const prior = xpos.slice()
    water.update({ liquid, data: { xpos } } as PhysicalWorld)
    assert.deepEqual(xpos, prior)
    const surfaces = water.group.children.filter(
      (c): c is MarchingCubes => c.visible && c instanceof MarchingCubes,
    )
    const drops = water.group.children.find((c): c is InstancedMesh => c instanceof InstancedMesh)!
    return { surfaces, drops }
  }
  return { water, draw, xpos }
}

test('a detached droplet leaves connected water at the same scale and shape', () => {
  const { water, draw, xpos } = fixture([0.01, 0.03, 0.05, 0.1])
  const { surfaces, drops } = draw()
  assert.equal(surfaces.length, 1)
  const mesh = surfaces[0]
  assert(mesh.count > 0)
  // Adjacent particles must have a filled neck halfway between them.
  const x = Math.round(mesh.size * (0.5 + (0.02 - mesh.position.x) / (2 * mesh.scale.x)))
  assert(mesh.field[x + mesh.size * (mesh.size / 2) * (1 + mesh.size)] > mesh.isolation)
  const shape = mesh.positionArray.slice(0, mesh.count * 3)
  const width = mesh.scale.x
  xpos[12] = 3
  assert.equal(draw().surfaces[0], mesh)
  assert.equal(mesh.scale.x, width)
  assert.deepEqual(mesh.positionArray.slice(0, mesh.count * 3), shape)
  assert.equal(drops.count, 1)
  const point = new Matrix4()
  drops.getMatrixAt(0, point)
  assert.equal(point.elements[12], 3)
  water.dispose()
})

test('a spill reuses a bounded number of surfaces and removes old ones after separation', () => {
  const { water, draw, xpos } = fixture(
    Array.from({ length: 16 }, (_, i) => Math.floor(i / 2) * 0.2 + (i % 2) * 0.02),
  )
  const { surfaces, drops } = draw()
  assert.equal(surfaces.length, 5)
  assert.equal(drops.count, 6)
  for (let i = 1; i <= 16; i++) xpos[i * 3] = i * 0.2
  assert.equal(draw().surfaces.length, 0)
  assert.equal(drops.count, 16)
  for (let i = 1; i <= 16; i++) xpos[i * 3] = i * 0.02
  assert.deepEqual(draw().surfaces, [surfaces[0]])
  assert.equal(drops.visible, false)
  assert.equal(water.group.children.length, 6)
  let disposed = 0
  for (const mesh of surfaces) mesh.geometry.addEventListener('dispose', () => disposed++)
  drops.addEventListener('dispose', () => disposed++)
  water.dispose()
  assert.equal(disposed, 6)
})
