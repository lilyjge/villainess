// Write a lightweight local review. Its stills and eye frames stay in
// separate folders. Selecting one costs a single local image decode.
import { readFile, writeFile, access } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { examples } from './body-library.mjs'
import { cards } from './body-cards.mjs'
import { version, PhysicalWorld } from '../src/physical/world.ts'
import { roomStudies } from '../src/content/operation.ts'

const partial = process.argv.includes('--partial')
const root = 'test-results/body/'
const read = async (name) => JSON.parse(await readFile(root + name + '.json', 'utf8'))
const { runs } = await examples({ partial })
const groups = await cards()
const missing = []
for (const { items } of groups)
  for (const row of items)
    await access(root + 'scenes/' + row.shot).catch(() => missing.push(row.shot))
if (!partial) assert.equal(missing.length, 0, 'Generate missing views with npm run body:plates')
const perf = []
for (const name of [
  'performance',
  'performance-joints',
  'performance-detailed',
  'performance-detailed-480',
]) {
  const report = await read(name).catch((e) => {
    if ((!partial && !name.endsWith('-480')) || e.code !== 'ENOENT') throw e
  })
  if (!report) continue
  assert.equal(report.rate, name.endsWith('-480') ? 480 : 720)
  if (!partial) assert.equal(report.cases.length, 4, name + ' needs one, five, ten and follow')
  for (const c of report.cases) {
    if (!partial) assert(c.frames === c.draws && c.frames === 150 && c.images === 30 * c.n)
    const { times, ...row } = c
    perf.push({ ...row, mode: report.balance, rate: report.rate })
  }
}
const profile = await read('../physical/profile/performance-detailed').catch((e) => {
  if (!partial || e.code !== 'ENOENT') throw e
})
if (!partial) {
  assert.equal(profile.profile?.frames, 150)
  assert.equal(profile.profile?.images, 150)
  assert.equal(profile.profile?.physicsOnly?.exact, true)
  assert.equal(profile.idle?.ticks, 0)
  assert.equal(profile.idle?.draws, 0)
  assert.equal(profile.idle?.images, 0)
}
const axes = await read('axes')
assert.equal(axes.version, version)
assert.equal(axes.results.length, 8)
assert.equal(
  axes.results.reduce((total, r) => total + r.pulses, 0),
  2496,
)
const map = {}
for (const model of ['detailed', 'grouped']) {
  const w = new PhysicalWorld({
    name: 'Review',
    people: [{ x: 0, z: 0, fingers: model === 'detailed', eyes: model === 'detailed' }],
  })
  try {
    map[model] = Object.fromEntries(
      w.rigs[0].axes.map((a) => [
        a.name,
        { parent: a.parent, child: a.child, direction: a.direction, rest: a.rest, range: a.range },
      ]),
    )
  } finally {
    w.free()
  }
}
const measurements = await read('measurements/results')
assert.equal(measurements.version, version)
const controls = measurements.cases.map((c) => ({
  name: c.name,
  flags: c.flags,
  reference: c.reference?.flags,
}))
if (!partial) {
  assert.equal(controls.length, 54)
  assert(controls.every((c) => Array.isArray(c.flags) && Array.isArray(c.reference)))
  assert.equal(runs.length, 196)
}
const data = {
  version,
  partial,
  runs,
  groups,
  missing,
  axes,
  map,
  perf,
  controls,
  profile: profile?.profile,
  idle: profile?.idle,
  rooms: roomStudies.map((s) => s.fixture.name),
  rates: measurements.rates,
  reference: measurements.reference,
}
const html = await readFile('src/lab/physical.html', 'utf8')
const code = await readFile('src/lab/review.mjs', 'utf8')
const css = await readFile('src/lab/review.css', 'utf8')
const result = html
  .replace('/* review-style */', () => css)
  .replace('<!-- data -->', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
  .replace('/* review-code */', () => code.replace(/<\/script/gi, '<\\/script'))
await writeFile(root + 'Physical.html', result)
console.log(
  runs.length,
  'recordings and',
  groups.reduce((n, g) => n + g.items.length, 0),
  'paired physical trials',
)
console.log('Open ' + root + 'Physical.html')
