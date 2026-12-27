// Assemble double-clickable Mac review files from Vite's production build.
// Keep the Blender master, textures, and normal browser build untouched.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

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
for (const name of await readdir('dist/assets')) {
  if (name.endsWith('.png')) await embed('/assets/' + name, 'image/png')
}
html = html.replace(style[0], () => '<style>' + css + '</style>')
html = html.replace(
  '</body>',
  () => '<script type="text/plain" id="third-party-licenses">' + licenses + '</script></body>',
)
// Each offline file carries only the rig used for that session.
const shared = code
for (const [entry, file, model] of [
  ['gallery', 'Palace', 'consort'],
  ['simulation', 'Simulation', 'consort-day'],
]) {
  code = shared
  await embed('/models/' + model + '.glb', 'model/gltf-binary')
  const page = html
    .replace('<body>', '<body data-entry="' + entry + '">')
    .replace(
      script[0],
      () => '<script type="module">' + code.replace(/<\/script/gi, '<\\/script') + '</script>',
    )
  const out = 'dist/' + file + '.html'
  await writeFile(out, page)
  console.log('Standalone browser review written to ' + out)
}
