// Three uses the view camera's layers for both the colour and shadow
// passes. A cutaway must disappear from sight and picking while its
// walls and roof still keep direct sunlight out of the room.
import { Mesh, MeshBasicMaterial, NeverDepth, type Material, type Object3D } from 'three'

const original = new WeakMap<Mesh, Material | Material[]>()
const shadows = new WeakMap<Material, MeshBasicMaterial>()

function shadowOnly(m: Material) {
  let hidden = shadows.get(m)
  if (!hidden) {
    hidden = new MeshBasicMaterial({
      side: m.side,
      depthFunc: NeverDepth,
      colorWrite: false,
      depthWrite: false,
      alphaTest: m.alphaTest,
      alphaMap: 'alphaMap' in m ? (m as MeshBasicMaterial).alphaMap : null,
      map: 'map' in m ? (m as MeshBasicMaterial).map : null,
    })
    hidden.shadowSide = m.shadowSide
    hidden.visible = m.visible
    shadows.set(m, hidden)
  }
  return hidden
}
export function cutSurface(object: Object3D, hide: boolean, keepShadow: boolean) {
  const shadow = hide && keepShadow && object.castShadow && object instanceof Mesh
  object.layers.set(hide && !shadow ? 1 : 0)
  if (!(object instanceof Mesh)) return
  const prior = original.get(object)
  if (shadow && !prior) {
    const mat = object.material
    original.set(object, mat)
    object.material = Array.isArray(mat) ? mat.map(shadowOnly) : shadowOnly(mat)
  } else if (!shadow && prior) {
    object.material = prior
    original.delete(object)
  }
}

export const shadowCut = (mesh: Mesh) => original.has(mesh)
