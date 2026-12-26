import assert from 'node:assert/strict'
import { test } from 'node:test'
import { crc32, inflateSync } from 'node:zlib'
import { rgbPNG } from '../src/perception/png.ts'

test('opaque sensor readback survives row reversal, filtering and standard PNG checks', () => {
  const pixels = new Uint8Array([
    11, 12, 13, 255, 75, 10, 210, 255, 10, 10, 10, 255, 15, 16, 18, 255,
  ])
  const value = rgbPNG(pixels, 2, 2)
  assert.equal(value, rgbPNG(pixels, 2, 2))
  const data = Buffer.from(value.split(',')[1], 'base64')
  assert.deepEqual([...data.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  let i = 8
  for (const kind of ['IHDR', 'IDAT', 'IEND']) {
    const n = data.readUInt32BE(i)
    assert.equal(data.subarray(i + 4, i + 8).toString(), kind)
    const payload = data.subarray(i + 8, i + 8 + n)
    assert.equal(crc32(data.subarray(i + 4, i + 8 + n)), data.readUInt32BE(i + 8 + n))
    if (kind === 'IHDR') assert.deepEqual([...payload], [0, 0, 0, 2, 0, 0, 0, 2, 8, 2, 0, 0, 0])
    if (kind === 'IDAT')
      assert.deepEqual(
        [...inflateSync(payload)],
        [4, 10, 10, 10, 5, 6, 8, 4, 1, 2, 3, 60, 250, 192],
      )
    i += 12 + n
  }
  assert.equal(i, data.length)
})

test('the RGB encoder rejects missing pixels and unexpected transparency', () => {
  for (const alpha of [0, 1, 249, 254])
    assert.throws(() => rgbPNG(new Uint8Array([0, 0, 0, alpha]), 1, 1), /opaque/)
  assert.throws(() => rgbPNG(new Uint8Array(4), 1, 2), /complete/)
  assert.throws(() => rgbPNG(new Uint8Array(0), 0, 0), /complete/)
})

test('the lookup matches a direct Paeth predictor across all signed difference pairs', () => {
  // A pair of differences can occur for 8-bit values only if both
  // neighbours fit around a common diagonal. Lay out 2×2 blocks to
  // span these cases, including ties, zeroes and both ends of the range.
  const w = 1022,
    h = 1022,
    pixels = new Uint8Array(w * h * 4)
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255
  const offset = (x: number, y: number) => 4 * (x + (h - y - 1) * w)
  for (let x = -255; x <= 255; x++)
    for (let y = -255; y <= 255; y++) {
      const low = Math.max(0, -x, -y)
      const high = Math.min(255, 255 - x, 255 - y)
      if (low > high) continue
      const pos = offset(2 * (x + 255), 2 * (y + 255))
      for (let channel = 0; channel < 3; channel++) {
        const c = channel === 0 ? low : channel === 1 ? high : (low + high) >> 1
        pixels[pos + channel] = c
        pixels[pos - w * 4 + channel] = c + x
        pixels[pos + 4 + channel] = c + y
        pixels[pos - w * 4 + 4 + channel] = Math.abs(43 * x + 23 * y) % 256
      }
    }
  const png = Buffer.from(rgbPNG(pixels, w, h).split(',')[1], 'base64')
  const filtered = inflateSync(png.subarray(41, 41 + png.readUInt32BE(33)))
  let k = 0
  for (let y = 0; y < h; y++) {
    assert.equal(filtered[k++], 4)
    for (let x = 0; x < w; x++)
      for (let j = 0; j < 3; j++) {
        const pos = offset(x, y) + j
        const a = x ? pixels[pos - 4] : 0,
          b = y ? pixels[pos + 4 * w] : 0,
          c = x && y ? pixels[pos + 4 * w - 4] : 0
        const p = a + b - c,
          da = Math.abs(a - p),
          db = Math.abs(b - p),
          dc = Math.abs(c - p)
        const pred = da <= db && da <= dc ? a : db <= dc ? b : c
        if (filtered[k++] !== ((pixels[pos] - pred) & 255)) assert.fail('Paeth mismatch at ' + pos)
      }
  }
})
