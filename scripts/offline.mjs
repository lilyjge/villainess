// Assemble one double-clickable Mac review file from Vite's production build.
// Keep the Blender master, textures, and normal browser build untouched.
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises'
import assert from 'node:assert/strict'

const out = 'output/protagonist/The-Crimson-Sachet.html'
let html = await readFile('dist/index.html', 'utf8')
const script = html.match(/<script type="module"[^>]* src="(\/assets\/[^"]+\.js)"><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]* href="(\/assets\/[^"]+\.css)">/)
assert(script && style, 'Build the application with Vite first')
const css = await readFile('dist' + style[1], 'utf8')
const licenses = await readFile('dist/third-party-licenses.txt', 'utf8')
let code = await readFile('dist' + script[1], 'utf8')
async function embed(path, mime) {
  const bytes = await readFile('dist' + path)
  assert(code.includes(path), 'Missing reference to ' + path)
  code = code.replaceAll(path, () => 'data:' + mime + ';base64,' + bytes.toString('base64'))
}
await embed('/models/consort.glb', 'model/gltf-binary')
for (const name of await readdir('dist/assets')) {
  if (name.endsWith('.png')) await embed('/assets/' + name, 'image/png')
}
html = html.replace(style[0], () => '<style>' + css + '</style>')
html = html.replace(
  script[0],
  () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>',
)
html = html.replace(
  '</body>',
  () => '<script type="text/plain" id="third-party-licenses">' + licenses + '</script></body>',
)
await mkdir('output/protagonist', { recursive: true })
await writeFile(out, html)
console.log('Standalone browser review written to ' + out)
