// GLB 2.0 utilities for sampling the rig in Node. Geometry and embedded image
// bytes stay untouched, including Blender's original accessors and bind matrices.
import { readFile } from 'node:fs/promises'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export const basePath = 'public/models/consort.glb'
export const animatedPath = 'output/protagonist/Consort-animated.glb'

export async function readModel(file = basePath) {
  const raw = await readFile(file)
  if (
    raw.toString('ascii', 0, 4) !== 'glTF' ||
    raw.readUInt32LE(4) !== 2 ||
    raw.readUInt32LE(8) !== raw.length ||
    raw.toString('ascii', 16, 20) !== 'JSON'
  )
    throw Error('Expected a GLB 2.0 file')
  const end = 20 + raw.readUInt32LE(12)
  const spec = JSON.parse(raw.toString('utf8', 20, end))
  if (raw.toString('ascii', end + 4, end + 8) !== 'BIN\0' || spec.buffers.length !== 1)
    throw Error('Expected one embedded GLB buffer')
  return { spec, bin: raw.subarray(end + 8) }
}

export function pack(spec, bin) {
  const json = Buffer.from(JSON.stringify(spec))
  const padded = (json.length + 3) & ~3
  const out = Buffer.alloc(28 + padded + bin.length, 32)
  out.write('glTF')
  out.writeUInt32LE(2, 4)
  out.writeUInt32LE(out.length, 8)
  out.writeUInt32LE(padded, 12)
  out.write('JSON', 16)
  json.copy(out, 20)
  out.writeUInt32LE(bin.length, 20 + padded)
  out.write('BIN\0', 24 + padded)
  bin.copy(out, 28 + padded)
  return out
}

export async function sampleScene({ spec, bin }) {
  // No DOM or texture decoder is required to evaluate joint and morph tracks.
  const rig = structuredClone(spec)
  for (const m of rig.meshes) for (const p of m.primitives) delete p.material
  for (const field of ['materials', 'textures', 'images', 'samplers']) delete rig[field]
  const bytes = pack(rig, bin)
  return new GLTFLoader().parseAsync(
    bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
    '',
  )
}
