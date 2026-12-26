// Encode the existing opaque, bottom-up WebGL readback directly. Paeth
// prediction and DEFLATE are lossless. Decoders recover each original RGB
// sample. The browser canvas encoder remains available for old recordings.
import { zlibSync } from 'three/addons/libs/fflate.module.js'

const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1
  return n
})

// Paeth is translation invariant. Store the chosen offset from the
// upper-left byte for every possible pair of signed colour differences.
let offsets: Int16Array | undefined
function paethTable() {
  if (offsets) return offsets
  offsets = new Int16Array(512 * 511)
  for (let a = -255; a <= 255; a++)
    for (let b = -255; b <= 255; b++) {
      const x = Math.abs(b),
        y = Math.abs(a),
        z = Math.abs(a + b)
      offsets[(a + 255) * 512 + b + 255] = x <= y && x <= z ? a : y <= z ? b : 0
    }
  return offsets
}
function scanlines(pixels: Uint8Array, w: number, h: number) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w <= 0 ||
    h <= 0 ||
    pixels.length !== w * h * 4
  )
    throw Error('Expected complete RGBA readback')
  const data = new Uint8Array(h * (w * 3 + 1))
  const stride = 4 * w
  const choose = paethTable()
  let k = 0
  for (let y = h - 1; y >= 0; y--) {
    data[k++] = 4
    let r = 0,
      g = 0,
      b = 0
    let dr = 0,
      dg = 0,
      db = 0
    const above = y < h - 1
    for (let i = y * stride; i < (y + 1) * stride; i += 4) {
      if (pixels[i + 3] !== 255) throw Error('Expected opaque camera')
      const u = i + stride
      const ur = above ? pixels[u] : 0,
        ug = above ? pixels[u + 1] : 0,
        ub = above ? pixels[u + 2] : 0
      const pr = dr + choose[(r - dr + 255) * 512 + ur - dr + 255]
      const pg = dg + choose[(g - dg + 255) * 512 + ug - dg + 255]
      const pb = db + choose[(b - db + 255) * 512 + ub - db + 255]
      r = pixels[i]
      g = pixels[i + 1]
      b = pixels[i + 2]
      data[k++] = r - pr
      data[k++] = g - pg
      data[k++] = b - pb
      dr = ur
      dg = ug
      db = ub
    }
  }
  return data
}
function base64(data: Uint8Array) {
  if ('toBase64' in data && typeof data.toBase64 === 'function') return data.toBase64() as string
  let text = ''
  for (let i = 0; i < data.length; i += 16384)
    text += String.fromCharCode(...data.subarray(i, i + 16384))
  return btoa(text)
}
export function rgbPNG(pixels: Uint8Array, w: number, h: number) {
  const payload = zlibSync(scanlines(pixels, w, h), { level: 1 })
  const bytes = new Uint8Array(57 + payload.length)
  const view = new DataView(bytes.buffer)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10])
  let offset = 8
  function chunk(type: string, data: Uint8Array) {
    view.setUint32(offset, data.length)
    offset += 4
    const start = offset
    for (let i = 0; i < 4; i++) bytes[offset++] = type.charCodeAt(i)
    bytes.set(data, offset)
    offset += data.length
    let crc = -1
    for (let i = start; i < offset; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ bytes[i]) & 255]
    view.setUint32(offset, ~crc)
    offset += 4
  }
  const header = new Uint8Array(13)
  const size = new DataView(header.buffer)
  size.setUint32(0, w)
  size.setUint32(4, h)
  header.set([8, 2], 8) // Eight bits per channel, opaque RGB, non-interlaced.
  chunk('IHDR', header)
  chunk('IDAT', payload)
  chunk('IEND', new Uint8Array())
  return 'data:image/png;base64,' + base64(bytes)
}
