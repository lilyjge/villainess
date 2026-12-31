// Compact the numeric evidence into a single file. Full traces and motor
// recordings stay alongside it for inspection. No server or fetch is needed.
import { readFile, writeFile, access } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { studies } from '../src/content/physical.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
import { version } from '../src/physical/world.ts'
const out = 'test-results/body/'
const read = async (key) =>
  JSON.parse(await readFile(out + 'measurements/' + key + '.json', 'utf8'))
const { rates, reference, limits, cases, version: engine } = await read('results')
assert.equal(version, engine)
assert.equal(rates[0], baseRate)
assert(cases.length && new Set(cases.map((x) => x.name)).size === cases.length)
const results = []
for (const record of cases) {
  const { name, base, flags, fine, index: i } = record
  assert.equal(studies[i].fixture.name, name)
  const runs = {}
  const labels = []
  const checks = [
    [rates[0], record.a],
    [rates[1], record.b],
    [reference[0], record.reference?.a],
    [reference[1], record.reference?.b],
    [1920, fine],
  ]
  for (const [rate, expected] of checks) {
    if (!expected) continue
    const key = base + '-' + rate
    const { rows, initial, final, restored, result } = await read(key)
    assert.deepEqual({ ...result, restored }, expected)
    assert.equal(initial.fixture.name, name)
    assert.equal(initial.substeps * hz, rate)
    assert.equal(final.tick, rows.length - 1)
    assert.equal(final.tick, studies[i].duration || 180)
    for (const tick of restored) await access(out + 'measurements/' + key + '-at-' + tick + '.json')
    await access(out + 'measurements/' + key + '.xml')
    const samples = []
    function metric(label, unit, get) {
      if (rate === rates[0]) labels.push([label, unit])
      const values = rows.map((row) => Math.round(get(row) * 1000) / 1000)
      assert(values.every(Number.isFinite))
      samples.push(values)
    }
    for (const k of Object.keys(rows[0].mechanisms)) {
      if (k.startsWith('lid'))
        metric('Lid ' + (1 + Number(k.slice(3))) + ' angle', 'rad', (r) => r.mechanisms[k])
      else
        metric(
          'Screen ' + (1 + Number(k.slice(4))) + ' travel',
          'mm',
          (r) => 1000 * r.mechanisms[k],
        )
    }
    for (const [j, object] of (initial.fixture.objects ?? []).entries()) {
      if (object.fixed) continue
      const tag = 'Load ' + (j + 1) + ' · '
      for (const k of [1, 0, 2])
        metric(tag + ['X', 'height', 'Z'][k], 'mm', (r) => r.load[j].at[k] * 1000)
      if (object.shape !== 'sphere')
        metric(tag + 'tilt from vertical', '°', (r) => {
          const [x, , z] = r.load[j].q
          return (Math.acos(Math.max(-1, 1 - 2 * (x * x + z * z))) * 180) / Math.PI
        })
      for (const k of initial.fixture.people.keys()) {
        metric(tag + 'upward force from body ' + (k + 1), 'N', (r) =>
          Object.entries(r.load[j].forces).reduce(
            (sum, [key, v]) => sum + (key.startsWith('p' + k + '_') ? v[1] : 0),
            0,
          ),
        )
      }
    }
    for (const j of initial.fixture.people.keys()) {
      for (const k of [1, 0, 2])
        metric(
          'Pelvis ' + (j + 1) + ' · ' + ['X', 'height', 'Z'][k],
          'mm',
          (r) => r.hips[j][k] * 1000,
        )
    }
    metric('Finger contacts · normal force', 'N', (r) => r.gripN)
    metric('Largest contact force on a pair', 'N', (r) => r.peakForce)
    metric('Greatest overlap', 'mm', (r) => r.peakDepth * 1000)
    metric('Body 1 · upright aid', 'N·m', (r) => Math.hypot(...r.aid))
    metric('Body 1 · maximum motor effort', '%', (r) => 100 * r.maxDrive)
    for (const j of [0, 1]) {
      let slip = 0
      metric(
        'Body 1 · ' + ['left', 'right'][j] + ' foot slip',
        'mm',
        (r) => (slip += (1000 * r.soles[j]) / hz),
      )
    }
    metric('Solver frequency', 'Hz', (r) => r.substeps * hz)
    assert.equal(labels.length, samples.length)
    runs[rate] = { restored, samples }
  }
  // Start with the largest failed displacement, or the main moving axis.
  const first = runs[rates[0]].samples,
    second = runs[rates[1]].samples
  const range = (a) => Math.max(...a) - Math.min(...a)
  const score = first.map((a, j) => {
    if (labels[j][0].match(/^Screen|^Lid/) && range(a) > 0.01) return 1e4
    if (labels[j][1] !== 'mm' || !labels[j][0].match(/^Load|^Pelvis/)) return -1
    const difference = Math.abs(a.at(-1) - second[j].at(-1))
    const limit = labels[j][0].startsWith('Load') ? limits.position : limits.walk
    return difference > 1000 * limit ? 1e5 + difference : range(a)
  })
  const axis = score.indexOf(Math.max(...score))
  const line = first[axis]
  const travel = line.map((x) => Math.abs(x - line[0]))
  const t = score[axis] > 1e5 ? line.length - 1 : travel.indexOf(Math.max(...travel))
  results.push({
    name,
    base,
    note: studies[i].note,
    noSlip: studies[i].fixture.noSlip !== false,
    runs,
    labels,
    flags,
    coarse: record.reference?.flags ?? [],
    axis,
    t,
  })
}
const report = { engine, hz, rates, reference, limits, results, total: studies.length }
const source = await readFile('src/lab/report.html', 'utf8')
const payload = JSON.stringify(report).replaceAll('<', '\\u003c')
const path = out + 'Review.html'
await writeFile(
  path,
  source.replace('<!-- report -->', () => payload),
)
console.log(path, results.length, 'studies')
