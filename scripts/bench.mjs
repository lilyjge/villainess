// Standalone review and machine-readable evidence, separate from Palace.html.
import { build } from 'vite'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { cpus } from 'node:os'
import * as fixture from '../src/bench/fixture.ts'
import { run, versions, openBench } from '../src/bench/run.ts'
import { measure } from '../src/bench/measure.ts'
import { modelXml } from '../src/bench/mujoco.ts'
const out = 'test-results/bench'
await mkdir(out, { recursive: true })
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    target: 'esnext',
    lib: { entry: 'src/bench/viewer.ts', formats: ['es'], fileName: 'review' },
    rollupOptions: { external: ['module'], output: { inlineDynamicImports: true } },
  },
})
const code = result[0].output[0].code
const html = await readFile('src/bench/index.html', 'utf8')
const wasm = await readFile('node_modules/@mujoco/mujoco/mujoco.wasm', 'base64')
const notices = await Promise.all(
  ['three', '@dimforge/rapier3d-compat'].map((p) =>
    readFile('node_modules/' + p + '/LICENSE', 'utf8'),
  ),
)
await writeFile(
  out + '/review.html',
  html.replace(
    '</html>',
    () => `
<script type="text/plain" id="licenses">Three.js
${notices[0]}
MuJoCo 4.2.0 (Google DeepMind) and Rapier (Dimforge)
${notices[1]}</script>
<script type="text/plain" id="mujoco-wasm">${wasm}</script>
<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script></html>`,
  ),
)
console.log('Open ' + out + '/review.html')
if (!process.argv.includes('--viewer')) {
  const { engines, trials, applicable, hz, ticks } = fixture
  const measurements = []
  const costs = []
  for (const n of [12, 24]) {
    for (const t of trials) {
      await writeFile(out + '/' + t.name + '-' + n * hz + '.xml', modelXml(t, 1 / (hz * n)))
      for (const engine of engines.filter((e) => applicable(e, t))) {
        const rows = run(engine, t, n)
        const m = measure(engine, t, rows)
        measurements.push({ engine, trial: t.name, hz: hz * n, ...m })
        if (m.flags.length) console.log(engine, t.name, hz * n, m.flags)
        await writeFile(
          out + '/' + t.name + '-' + engine + '-' + n * hz + '.json',
          JSON.stringify(rows),
        )
      }
    }
    for (const engine of engines) {
      const samples = []
      for (let i = 0; i < 9; i++) {
        const bench = openBench(
          engine,
          trials.find((t) => t.name === 'Heavy'),
          n,
        )
        const start = performance.now()
        for (let j = 0; j < n * ticks; j++) bench.step()
        const elapsed = performance.now() - start
        bench.free()
        if (i >= 2) samples.push((elapsed * hz) / ticks)
      }
      samples.sort((a, b) => a - b)
      costs.push({ engine, hz: hz * n, msPerSecond: samples[3], samples })
    }
  }
  console.table(costs.map(({ samples, ...row }) => row))
  await writeFile(
    out + '/results.json',
    JSON.stringify(
      { cpu: cpus()[0].model, node: process.version, versions, fixture, measurements, costs },
      null,
      2,
    ),
  )
}
