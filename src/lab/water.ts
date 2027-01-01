import { Group, InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry } from 'three'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import type { PhysicalWorld } from '../physical/world.ts'
import type { Fluid } from '../physical/schema.ts'

// A single far-flung parcel should not change the resolution of the pool.
// Find connected components within the solver's neighbour distance. A
// bounded set of reusable grids handles the largest groups for both lenses.
function clusters(ids: number[], pos: ArrayLike<number>, spacing: number) {
  const remaining = new Set(ids)
  const groups: number[][] = []
  const radius2 = (1.7 * spacing) ** 2
  for (const root of ids) {
    if (!remaining.delete(root)) continue
    const group = [root]
    for (const id of group) {
      const a = id * 3
      for (const next of remaining) {
        const b = next * 3
        if (
          (pos[a] - pos[b]) ** 2 + (pos[a + 1] - pos[b + 1]) ** 2 + (pos[a + 2] - pos[b + 2]) ** 2 <
          radius2
        ) {
          remaining.delete(next)
          group.push(next)
        }
      }
    }
    groups.push(group)
  }
  return groups.sort((a, b) => b.length - a.length)
}

// Compact poly6 field. The isosurface of a lone sample is its collision
// sphere. Close neighbours fill the neck between them without a long tail.
const reach = 1.5
function deposit(mesh: MarchingCubes, radius: number, x: number, y: number, z: number) {
  const { field, size } = mesh
  const inv = 1 / (radius * radius)
  for (let k = Math.ceil(z - radius); k <= z + radius; k++) {
    const dz2 = (k - z) ** 2
    for (let j = Math.ceil(y - radius); j <= y + radius; j++) {
      const d2 = dz2 + (j - y) ** 2
      for (let i = Math.ceil(x - radius); i <= x + radius; i++) {
        const q = 1 - (d2 + (i - x) ** 2) * inv
        if (q > 0) field[i + size * (j + size * k)] += q * q * q
      }
    }
  }
}

export class Water {
  readonly group = new Group()
  private readonly drops: InstancedMesh
  private readonly surfaces: MarchingCubes[] = []
  private readonly material: MeshStandardMaterial
  private readonly mat = new Matrix4()
  constructor(f: Fluid, shadow: boolean) {
    this.material = new MeshStandardMaterial({
      color: f.color ?? 0x389ec5,
      roughness: 0.16,
    })
    this.drops = new InstancedMesh(
      new SphereGeometry(f.spacing / 2, 16, 10),
      this.material,
      f.points.length,
    )
    this.group.add(this.drops)
    this.drops.frustumCulled = false
    this.drops.receiveShadow = shadow
  }
  private drawSurface(index: number, ids: number[], pos: ArrayLike<number>, spacing: number) {
    const low = [Infinity, Infinity, Infinity],
      high = [-Infinity, -Infinity, -Infinity]
    for (const id of ids)
      for (let j = 0; j < 3; j++) {
        low[j] = Math.min(low[j], pos[id * 3 + j])
        high[j] = Math.max(high[j], pos[id * 3 + j])
      }
    const size = Math.max(...high.map((n, j) => n - low[j])) + 4 * spacing
    const resolution = index === 0 ? 48 : 28
    if (size > spacing * resolution * 0.48) return false
    let mesh = this.surfaces[index]
    if (!mesh) {
      mesh = new MarchingCubes(resolution, this.material, false, false, index === 0 ? 26000 : 7500)
      mesh.isolation = (1 - (0.5 / reach) ** 2) ** 3
      mesh.frustumCulled = false
      mesh.receiveShadow = this.drops.receiveShadow
      this.surfaces.push(mesh)
      this.group.add(mesh)
    }
    const [x, y, z] = low.map((n, j) => (n + high[j]) / 2)
    mesh.position.set(x, y, z)
    mesh.scale.setScalar(size / 2)
    mesh.reset()
    const scale = resolution / size
    for (const id of ids) {
      deposit(
        mesh,
        spacing * reach * scale,
        resolution / 2 + (pos[id * 3] - x) * scale,
        resolution / 2 + (pos[id * 3 + 1] - y) * scale,
        resolution / 2 + (pos[id * 3 + 2] - z) * scale,
      )
    }
    mesh.update()
    mesh.visible = mesh.count > 0 && mesh.count <= mesh.positionArray.length / 3
    return mesh.visible
  }
  update(w: PhysicalWorld) {
    const { ids, fluid } = w.liquid!
    const pos = w.data.xpos
    let grids = 0,
      drops = 0
    for (const group of clusters(ids, pos, fluid.spacing)) {
      if (group.length > 1 && grids < 5 && this.drawSurface(grids, group, pos, fluid.spacing)) {
        grids++
      } else {
        for (const id of group)
          this.drops.setMatrixAt(
            drops++,
            this.mat.makeTranslation(pos[3 * id], pos[3 * id + 1], pos[3 * id + 2]),
          )
      }
    }
    for (let i = grids; i < this.surfaces.length; i++) this.surfaces[i].visible = false
    this.drops.count = drops
    this.drops.visible = drops > 0
    if (drops) this.drops.instanceMatrix.needsUpdate = true
  }
  dispose() {
    this.drops.dispose()
    this.drops.geometry.dispose()
    for (const mesh of this.surfaces) mesh.geometry.dispose()
    this.material.dispose()
  }
}
