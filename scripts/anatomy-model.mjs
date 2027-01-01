// Pass the solver's neutral dimensions directly to the separate Blender master.
// Work in test-results until the developer explicitly promotes a reviewed build.
import { mkdir, writeFile, copyFile } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { skeleton } from '../src/physical/human/body.ts'
import { rays, thumbLengths, thumbRay } from '../src/physical/human/hand.ts'
import { toes } from '../src/physical/human/leg.ts'

const out = resolve('test-results/anatomy/model')
await mkdir(out, { recursive: true })
await writeFile(
  out + '/bind.json',
  JSON.stringify({ root: skeleton(), rays, thumbLengths, thumbRay, toes }),
)
const path =
  process.env.BLENDER ??
  (process.platform === 'darwin' ? '/Applications/Blender.app/Contents/MacOS/Blender' : 'blender')
const result = spawnSync(
  path,
  [
    '--background',
    '--factory-startup',
    '-t',
    '1',
    '--python-exit-code',
    '1',
    '-P',
    'character/source/anatomy/build.py',
    '--',
    out,
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      OMP_NUM_THREADS: '1',
      OPENBLAS_NUM_THREADS: '1',
      VECLIB_MAXIMUM_THREADS: '1',
    },
  },
)
if (result.status !== 0) throw result.error ?? new Error('Anatomy build failed')
if (process.argv.includes('--install')) {
  for (const [ext, dir] of [
    ['blend', 'character'],
    ['glb', 'public/models'],
  ]) {
    await copyFile(out + '/practice.' + ext, dir + '/practice.' + ext)
  }
}
