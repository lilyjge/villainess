// The centre flower, paired scrolls and concave corners from the approved
// fittings. Keep the drawing sharp at hand distance. A second rendering of
// the same paths supplies height and metallic coverage to the material.
import { MeshStandardMaterial, NoColorSpace, PlaneGeometry } from 'three'
import { random, textureCanvas } from './paint.ts'
import type { Batch } from './paint.ts'

function drawing(raised: boolean) {
  return textureCanvas(1280, 288, (c) => {
    c.scale(2, 2)
    c.translate(320, 72)
    c.lineJoin = c.lineCap = 'round'
    const wood = c.createLinearGradient(0, -72, 0, 72)
    wood.addColorStop(0, '#391815')
    wood.addColorStop(0.28, '#64251c')
    wood.addColorStop(0.57, '#763328')
    wood.addColorStop(1, '#481918')
    c.fillStyle = raised ? '#090909' : wood
    c.fillRect(-320, -72, 640, 144)
    const rand = random(930)
    if (!raised)
      for (let i = 0; i < 1160; i++) {
        c.fillStyle = rand() > 0.5 ? '#ffaf7014' : '#280d1a25'
        c.fillRect(rand() * 780 - 460, rand() * 144 - 72, rand() * 94, rand() * 0.8)
      }
    function burnish(path: Path2D, width = 0) {
      const stroke = (pigment: string | CanvasGradient, weight: number, y = 0) => {
        c.save()
        c.translate(0, y)
        c.fillStyle = c.strokeStyle = pigment
        c.lineWidth = Math.max(0.01, weight)
        if (weight > 0) c.stroke(path)
        if (!width) c.fill(path)
        c.restore()
      }
      if (raised) {
        for (const [edge, height] of [
          [3, '#343434'],
          [1.5, '#616161'],
          [0.5, '#acacac'],
          [0, '#dfdfdf'],
        ] as const)
          stroke(height, width + edge)
        return
      }
      const gold = c.createLinearGradient(0, -58, 0, 58)
      for (const [t, color] of [
        [0, '#e4a846'],
        [0.21, '#ffc877'],
        [0.49, '#e8a147'],
        [0.72, '#ffd983'],
        [1, '#bc732f'],
      ] as const)
        gold.addColorStop(t, color)
      stroke('#210c0aa8', width + 4, 2.5)
      stroke('#552313', width + 2.6, 1.2)
      stroke('#954a21', width + 1.2)
      stroke('#ffdfa0', width, -0.82)
      stroke(gold, width, 0.35)
    }
    const bracket = new Path2D(
      'M -276 -59 H 276 Q 278 -38 304 -36 V 36 Q 278 38 276 59 H -276 Q -278 38 -304 36 V -36 Q -278 -38 -276 -59 Z',
    )
    burnish(bracket, 3.6)
    c.save()
    c.scale(0.972, 0.88)
    burnish(bracket, 1.15)
    c.restore()

    const leaf = new Path2D('M 0 0 C -12 -3 -14 -15 0 -29 C 12 -13 11 -7 0 0 Z')
    const bud = (x: number, y: number, angle: number, size: number) => {
      c.save()
      c.translate(x, y)
      c.rotate(angle)
      c.scale(size, size)
      burnish(leaf)
      if (!raised) {
        c.strokeStyle = '#a05822'
        c.lineWidth = 1.4
        c.stroke(new Path2D('M 0 0 Q 3 -9 0 -21'))
      }
      c.restore()
    }
    function bead(x: number, y: number, r: number) {
      const disc = new Path2D()
      disc.arc(x, y, r, 0, 2 * Math.PI)
      burnish(disc)
      if (!raised) {
        c.fillStyle = '#fff1b4'
        c.beginPath()
        c.arc(x - 0.28 * r, y - 0.34 * r, 0.31 * r, 0, 2 * Math.PI)
        c.fill()
      }
    }

    for (const side of [-1, 1]) {
      c.save()
      c.scale(side, 1)
      burnish(
        new Path2D(
          'M 46 16 C 107 28 110 -35 166 -34 C 211 -33 256 16 216 31 C 185 44 144 23 164 4 C 176 -7 191 1 186 12',
        ),
        5.6,
      )
      burnish(new Path2D('M 89 8 C 103 -5 110 -38 84 -39 C 62 -40 63 -13 77 -19'), 4.3)
      burnish(new Path2D('M 122 -17 C 150 -35 140 4 112 15 C 91 23 106 40 130 33'), 3.8)
      burnish(new Path2D('M 212 -12 C 256 -53 294 12 260 15 C 245 17 245 -4 257 0'), 5)
      for (const [x, y, a, k] of [
        [54, 13, 0.35, 0.96],
        [63, 15, 2.27, 0.99],
        [94, 3, -0.76, 0.81],
        [98, 21, 1.28, 0.8],
        [121, -14, -0.35, 0.76],
        [142, -24, 2.38, 0.91],
        [195, -24, 1.12, 0.98],
        [203, -18, -2.27, 0.84],
        [219, -9, 1.8, 0.78],
        [223, 28, 1.13, 0.82],
        [201, 34, -1.18, 0.79],
        [249, 12, 2.7, 0.73],
      ])
        bud(x, y, a, k)
      for (const [x, y, r] of [
        [47, -36, 3.1],
        [77, -19, 4.3],
        [130, 33, 4.5],
        [186, 12, 5],
        [257, 0, 3.9],
        [273, 27, 2.9],
      ])
        bead(x, y, r)
      c.restore()
    }
    for (const [n, r, scale] of [
      [10, 12, 1.12],
      [7, 4, 0.83],
    ]) {
      for (let i = 0; i < n; i++) {
        const t = ((i + 0.5) * Math.PI * 2) / n
        bud(Math.sin(t) * r, -Math.cos(t) * r, t, scale)
      }
    }
    bead(0, 0, 10)
    if (!raised)
      for (let i = 0; i < 6500; i++) {
        c.fillStyle = rand() > 0.28 ? '#451a1045' : '#ffde8d50'
        c.fillRect(rand() * 640 - 320, rand() * 144 - 72, 0.3 + rand() * 0.7, rand() * 1.7)
      }
  })
}

const stamp = new PlaneGeometry(1, 1)
let material: MeshStandardMaterial | undefined
function metal() {
  const bumpMap = drawing(true)
  bumpMap.colorSpace = NoColorSpace
  return new MeshStandardMaterial({
    map: drawing(false),
    bumpMap,
    bumpScale: 0.0017,
    metalnessMap: bumpMap,
    metalness: 0.28,
    roughness: 0.48,
  })
}
export function relief(
  b: Batch,
  x: number,
  y: number,
  z: number,
  width: number,
  height: number,
  front = true,
) {
  b.add(stamp, (material ??= metal()), 0xfff4e8, x, y, z, width, height, 1, front ? 0 : Math.PI)
}
