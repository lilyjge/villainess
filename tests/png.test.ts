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
