import {
  CanvasTexture,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  type Group,
} from 'three'
import type { Item } from '../world/types.ts'

// Ink lives on an actual upward-facing surface in every scene. Only the
// texture changes. Depth, occlusion and ray aims use the ordinary camera.
export function markingSurface(parent: Group, item: Item) {
  const sheet = document.createElement('canvas')
  const scale = Math.min(3100, 1024 / Math.max(item.width, item.depth))
  sheet.width = Math.max(1, Math.round(item.width * scale))
  sheet.height = Math.max(1, Math.round(item.depth * scale))
  const ink = sheet.getContext('2d')!
  const map = new CanvasTexture(sheet)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  const geometry = new PlaneGeometry(item.width, item.depth)
  const material = new MeshStandardMaterial({
    map,
    transparent: true,
    depthWrite: false,
    roughness: 0.87,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const plane = new Mesh(geometry, material)
  plane.name = 'Surface pigment'
  plane.rotation.x = -Math.PI / 2
  plane.position.y = item.height + 0.00004
  plane.receiveShadow = true
  parent.add(plane)
  let previous = ''
  return {
    draw(load: Item) {
      const marks = load.marks ?? []
      const key = JSON.stringify(marks)
      if (previous === key) return
      previous = key
      plane.visible = !!marks.length
      ink.clearRect(0, 0, sheet.width, sheet.height)
      for (const g of marks) {
        ink.save()
        ink.translate(sheet.width / 2, sheet.height / 2)
        ink.scale(sheet.width / item.width, sheet.height / item.depth)
        ink.translate(g.x, g.z)
        // Facing -Z, an inscription reads along +X. Orient each mark
        // separately, including when two people use different sides.
        ink.rotate(Math.PI - g.yaw)
        ink.scale(g.size / 100, g.size / 100)
        ink.fillStyle = '#' + g.color.toString(16).padStart(6, '0')
        ink.font = '600 92px "Songti SC", "Noto Serif CJK SC", serif'
        ink.textAlign = 'center'
        ink.textBaseline = 'middle'
        ink.fillText(g.char, 0, 0, 95)
        ink.restore()
      }
      map.needsUpdate = true
    },
    dispose() {
      geometry.dispose()
      map.dispose()
      material.dispose()
    },
  }
}
