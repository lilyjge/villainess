// Assemble one double-clickable Mac review file from Vite's production build.
// Keep the Blender master, textures, and normal browser build untouched.
import { readFile, readdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const day = process.argv.includes('--day')
const root = day ? 'dist/day' : 'dist'
const out = day ? 'dist/Court.html' : 'dist/Palace.html'
let html = await readFile(root + (day ? '/day.html' : '/index.html'), 'utf8')
const script = html.match(/<script type="module"[^>]* src="(\/assets\/[^"]+\.js)"><\/script>/)
const style = html.match(/<link rel="stylesheet"[^>]* href="(\/assets\/[^"]+\.css)">/)
assert(script && style, 'Build the application with Vite first')
const css = await readFile(root + style[1], 'utf8')
const licenses = await readFile(root + '/third-party-licenses.txt', 'utf8')
let code = await readFile(root + script[1], 'utf8')
async function embed(path, mime) {
  const bytes = await readFile(root + path)
  assert(code.includes(path), 'Missing reference to ' + path)
  code = code.replaceAll(path, () => 'data:' + mime + ';base64,' + bytes.toString('base64'))
}
await embed(day ? '/models/consort-day.glb' : '/models/consort.glb', 'model/gltf-binary')
for (const name of await readdir(root + '/assets')) {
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
await writeFile(out, html)
if (day && process.argv[3]) {
  // Embed only in a private local copy. Never put a session in a public build.
  const episode = JSON.stringify(JSON.parse(await readFile(process.argv[3], 'utf8'))).replaceAll(
    '<',
    '\\u003c',
  )
  const target = process.argv[4] || 'test-results/day/Watch.html'
  await writeFile(
    target,
    html.replace(
      '</body>',
      () => '<script id="episode" type="application/json">' + episode + '</script></body>',
    ),
  )
  console.log('Private recording written to ' + target)
}
console.log('Standalone browser review written to ' + out)
