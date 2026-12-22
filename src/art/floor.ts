import { Mesh, MeshStandardMaterial, PlaneGeometry, RepeatWrapping } from 'three'
import { random, textureCanvas } from './paint.ts'

function tile() {
  const rng = random(77)
  const tileMap = textureCanvas(1024, 1024, (c) => {
    c.fillStyle = '#a89280'
    c.fillRect(0, 0, 1024, 1024)
    for (let j = 0; j < 8; j++)
      for (let i = -1; i < 6; i++) {
        const x = ((i + (j % 2) * 0.5) * 1024) / 6,
          y = j * 128
        const w = 1024 / 6,
          h = 128
        const g = c.createLinearGradient(x, y - 2, x + w / 2, y + h)
        const base = 60 + rng() * 8
        g.addColorStop(0, 'hsl(25,19%,' + base + '%)')
        g.addColorStop(0.68, 'hsl(22,16%,' + (base + 1) + '%)')
        g.addColorStop(1, 'hsl(17,16%,' + (base - 5) + '%)')
        c.fillStyle = g
        c.beginPath()
        c.roundRect(x + 0.8, y + 0.7, w - 1.6, h - 1.4, 2.2)
        c.fill()
        c.lineWidth = 1.4
        c.strokeStyle = '#75503b3f'
        c.stroke()
        c.fillStyle = '#fff5e388'
        c.fillRect(x + 2, y + h - 2, w - 4, 1.6)
        c.fillRect(x + 1, y + 3, 1.4, h - 7)
      }
    for (let i = 0; i < 32000; i++) {
      c.fillStyle = rng() < 0.49 ? 'rgba(255,244,223,.22)' : 'rgba(91,73,61,.11)'
      c.fillRect(rng() * 1024, rng() * 1024, rng() * 3, rng() * 2)
    }
    for (let i = 0; i < 370; i++) {
      const x = rng() * 1024,
        y = rng() * 1024,
        d = 38 + rng() * 120
      const g = c.createRadialGradient(x, y, 0, x, y, d)
      const k = rng() > 0.45 ? '103,65,56' : '255,246,210'
      g.addColorStop(0, 'rgba(' + k + ',.05)')
      g.addColorStop(1, 'rgba(' + k + ',0)')
      c.fillStyle = g
      c.fillRect(x - d, y - d, 2 * d, 2 * d)
    }
  })
  tileMap.wrapS = tileMap.wrapT = RepeatWrapping
  tileMap.repeat.set(6, 6)
  tileMap.anisotropy = 8
  return tileMap
}

export function stoneFloor() {
  const map = tile()
  const mat = new MeshStandardMaterial({ map, roughness: 0.78, metalness: 0.01 })
  const mesh = new Mesh(new PlaneGeometry(28, 28).rotateX(-Math.PI / 2), mat)
  mesh.receiveShadow = true
  mesh.position.z = -4
  mesh.name = 'Court paving'
  return mesh
}
