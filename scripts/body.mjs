// The support code and art are the same as the gallery. Keep the larger
// experimental executable and its local evidence separate from dist/.
import { build } from 'vite'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
const dir = 'test-results/body'
await mkdir(dir, { recursive: true })
const result = await build({
  configFile: false,
  publicDir: false,
  build: {
    write: false,
    target: 'esnext',
    lib: { entry: 'src/lab/viewer.ts', formats: ['es'], fileName: 'body' },
    rollupOptions: { external: ['module'], output: { inlineDynamicImports: true } },
  },
})
const code = result[0].output.find((c) => c.type === 'chunk').code
const [html, wasm, model, practice, licenses] = await Promise.all([
  readFile('src/lab/index.html', 'utf8'),
  readFile('node_modules/@mujoco/mujoco/mujoco.wasm', 'base64'),
  readFile('public/models/consort-day.glb', 'base64'),
  readFile('public/models/practice.glb', 'base64'),
  readFile('public/third-party-licenses.txt', 'utf8'),
])
// Absence of measurements is normal on a clean checkout. The optional
// gallery contains only locally recorded control edits, no saved state.
const library = await readFile(dir + '/control/library.json', 'utf8').then(JSON.parse, (error) => {
  if (error.code !== 'ENOENT') throw error
  return []
})
const path = dir + '/Body.html'
const css = await readFile('src/lab/style.css', 'utf8')
await writeFile(
  path,
  html
    .replace('/* body-style */', () => css)
    .replace(
      '</body>',
      () => `
<script type="application/json" id="recordings">${JSON.stringify(library).replaceAll('<', '\\u003c')}</script>
<script type="text/plain" id="licenses">MuJoCo 4.2.0, Google DeepMind. Apache License 2.0.
${licenses}</script>
<script type="text/plain" id="mujoco-wasm">${wasm}</script>
<script type="text/plain" id="model">data:model/gltf-binary;base64,${model}</script>
<script type="text/plain" id="practice">data:model/gltf-binary;base64,${practice}</script>
<script type="module">${code.replace(/<\/script/gi, '<\\/script')}</script></body>`,
    ),
)
console.log('Open ' + path)
