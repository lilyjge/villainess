// Headless evidence, including both failures and successful trials.
// Set acceptance criteria here, before looking at the fine-step outcomes.
import assert from 'node:assert/strict'
import { mkdir, readFile, readdir, stat, writeFile, rename } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { studies } from '../src/content/physical.ts'
import { Playback } from '../src/lab/playback.ts'
import { PhysicalWorld, version } from '../src/physical/world.ts'
import { baseRate, hz, sub, xyz } from '../src/physical/schema.ts'
import { mj } from '../src/physical/mj.ts'
import { support, reactions } from '../src/physical/contact.ts'
import { Senses, timing } from '../src/physical/senses.ts'

const dir = 'test-results/body/measurements'
const { values: options } = parseArgs({
  options: { available: { type: 'boolean' }, resume: { type: 'boolean' } },
})
await mkdir(dir, { recursive: true })
const limits = { slide: 0.005, lid: 0.025, rise: 0.03, position: 0.04, walk: 0.1 }
async function save(path, object) {
  await writeFile(path + '.tmp', JSON.stringify(object))
  await rename(path + '.tmp', path)
}
const mm = (x) => Math.round(1000 * x)
const geom = mj.mjtObj.mjOBJ_GEOM.value
function name(w, k) {
  return w.names[w.model.geom_bodyid[k]]
}
// Force-weighted horizontal speed at the actual contact points. Pure
// rolling has zero tangential speed, even when the ankle is moving.
function slip(w, buffer) {
  const weight = [0, 0],
    sum = [0, 0]
  for (const c of w.contacts) {
    const g = c.a === 0 ? c.b : c.b === 0 ? c.a : -1
    if (g < 0) continue
    const m = name(w, g).match(/^p0_(Foot|Toe)_([LR])$/)
    if (!m) continue
    const j = Number(m[2] === 'R')
    mj.mj_objectVelocity(w.model, w.data, geom, g, buffer, 0)
    const [wx, wy, wz, x, , z] = buffer.GetView()
    const [dx, dy, dz] = sub(c.point, xyz(w.data.geom_xpos, g))
    sum[j] += c.force * Math.hypot(x + wy * dz - wz * dy, z + wx * dy - wy * dx)
    weight[j] += c.force
  }
  return weight.map((f, j) => (f > 10 ? sum[j] / f : 0))
}
function frame(w, buffer) {
  const objects = w.fixture.objects ?? []
  const pelvis = w.at('p0_Hips')
  const names = w.contacts.map((c) => [name(w, c.a), name(w, c.b)])
  const grip = names.map(([a, b], i) =>
    /_(Thumb|Fingers)_/.test(a + b) && /loose/.test(a + b) ? w.contacts[i].force : 0,
  )
  const joint = w.rigs[0].axes
  const d = w.data
  return {
    tick: w.tick,
    substeps: w.substeps,
    ...(w.pairTimes.length ? { pairTimes: structuredClone(w.pairTimes) } : {}),
    pelvis,
    hips: w.rigs.map((_, i) => w.at('p' + i + '_Hips')),
    soles: slip(w, buffer),
    gripN: grip.reduce((a, b) => a + b, 0),
    handContact: names.some(
      ([a, b]) => /_(Thumb|Fingers|Hand)_/.test(a + b) && /leaf|loose|lid/.test(a + b),
    ),
    load: objects.map((_, i) => ({
      at: w.at('loose' + i),
      q: w.orientation('loose' + i),
      supports: support(w, i),
      forces: Object.fromEntries(reactions(w, i)),
    })),
    mechanisms: Object.fromEntries([...w.spec.initial.keys()].map((k) => [k, w.joint(k)])),
    aid: [...w.rigs[0].aid],
    impacts: w.impacts,
    peakDepth: Math.max(0, ...w.impacts.map((c) => c.depth)),
    peakForce: Math.max(0, ...w.impacts.map((c) => c.peak)),
    maxDrive: Math.max(...joint.map((a) => Math.abs(d.actuator_force[a.u] / a.effort))),
    effort: joint.map((a) => d.actuator_force[a.u]),
    motors: joint.map((a) => d.qpos[a.q]),
  }
}
function summary(w, rows) {
  const last = rows.at(-1)
  const pick = (f) => Math.max(...rows.map(f))
  const origin = rows[0].load[0]?.at
  const end = last.load[0]?.at
  const slips = [0, 1].map((i) => rows.reduce((x, r) => x + r.soles[i] / hz, 0))
  return {
    tick: w.tick,
    hip: last.pelvis,
    bodies: last.hips.map((end, i) => ({
      end,
      lowest: Math.min(...rows.map((r) => r.hips[i][1])),
      recoveries: w.commands
        .filter((c) => c.source === 'recovery' && c.actor === i)
        .map((c) => c.at),
    })),
    loads: last.load.map((o, i) => ({
      fixed: !!w.fixture.objects[i].fixed,
      rise: pick((r) => r.load[i].at[1]) - rows[0].load[i].at[1],
      move: sub(o.at, rows[0].load[i].at),
    })),
    lowestHip: Math.min(...rows.map((r) => r.pelvis[1])),
    rise: origin ? pick((r) => r.load[0].at[1]) - origin[1] : 0,
    move: origin ? sub(end, origin) : null,
    peakGripN: pick((r) => r.gripN),
    peakAidNm: pick((r) => Math.hypot(...r.aid)),
    peakDepth: pick((r) => r.peakDepth),
    peakForce: pick((r) => r.peakForce),
    fastestHz: hz * pick((r) => r.substeps),
    endSupport: last.load.map((x) => x.supports),
    supportAt276: rows[276]?.load.map((x) => x.supports),
    mechanisms: Object.fromEntries(
      Object.entries(last.mechanisms).map(([k, v]) => [
        k,
        k.startsWith('lid') ? pick((r) => r.mechanisms[k]) : v,
      ]),
    ),
    recovery: w.commands.filter((c) => c.source === 'recovery').map((c) => c.at),
    firstContact: rows.find((r) => r.handContact)?.tick,
    slips,
  }
}
const signals = (a, b) => {
  const flags = []
  for (const [name, value] of Object.entries(a.mechanisms)) {
    const limit = name.startsWith('lid') ? limits.lid : limits.slide
    if (Math.abs(value - b.mechanisms[name]) > limit) flags.push(name)
  }
  for (const [i, x] of a.loads.entries()) {
    const y = b.loads[i]
    if (Math.abs(x.rise - y.rise) > limits.rise) flags.push('lift · load ' + (i + 1))
    if (Math.hypot(...sub(x.move, y.move)) > limits.position)
      flags.push('final object · load ' + (i + 1))
  }
  for (const [i, x] of a.bodies.entries()) {
    const y = b.bodies[i]
    if (x.lowest < 0.4 !== y.lowest < 0.4) flags.push('fall · body ' + (i + 1))
    if (Math.hypot(...sub(x.end, y.end)) > limits.walk) flags.push('pelvis · body ' + (i + 1))
    if (x.recoveries.length !== y.recoveries.length) flags.push('recovery count · body ' + (i + 1))
  }
  const hands = (x) =>
    x.supportAt276?.map((u) => u.filter((t) => /^p\d+_(Thumb|Fingers|Hand)_/.test(t)).sort())
  if (JSON.stringify(hands(a)) !== JSON.stringify(hands(b))) flags.push('hand support at 276')
  return flags
}
function verify(snapshot, history, w, senses) {
  const copy = new PhysicalWorld(snapshot.fixture, JSON.parse(JSON.stringify(snapshot)))
  try {
    const input = new Senses(copy, JSON.parse(JSON.stringify(history)))
    while (copy.tick < w.tick) {
      copy.step()
      input.sample(copy)
    }
    assert.deepEqual(copy.save(), w.save())
    assert.deepEqual(input.save(), senses.save())
  } finally {
    copy.free()
  }
}
async function measure(s, prefix, rate) {
  const p = new Playback(s, { rate }),
    { w } = p
  const buffer = new mj.DoubleBuffer(6)
  try {
    const rows = [frame(w, buffer)]
    const n = s.duration || 180
    for (let i = 0; i < n; i++) {
      p.advance()
      rows.push(frame(w, buffer))
    }
    const result = summary(w, rows)
    const before = result.firstContact ?? Math.ceil(n * 0.25)
    const during =
      result.peakGripN > 0
        ? rows.find((r) => r.gripN === result.peakGripN).tick
        : Math.min(n - 1, before + 8)
    const replay = new Playback(s, { rate })
    try {
      for (const tick of [before - 1, during]) {
        replay.seek(tick)
        verify(replay.w.save(), replay.senses.save(), w, p.senses)
        await save(prefix + '-' + rate + '-at-' + tick + '.json', replay.archive())
      }
    } finally {
      replay.free()
    }
    await writeFile(prefix + '-' + rate + '.xml', w.spec.xml)
    await save(prefix + '-' + rate + '.json', {
      initial: p.initial,
      rows,
      axes: w.rigs[0].axes.map((a) => a.name),
      surfaces: w.geomNames.map((g, i) => [name(w, i), g]),
      result,
      restored: [before - 1, during],
      final: w.save(),
    })
    return { ...result, restored: [before - 1, during] }
  } finally {
    p.free()
    buffer.delete()
  }
}
const cases = []
const rates = [baseRate, 2 * baseRate]
const reference = [480, 960]
// A trace is the last file written for a rate, after both restore checks.
// Reuse only completed runs with the same inputs and model, and invalidate
// them when the underlying physics or playback implementation changes.
const inputs = [
  'src/lab/playback.ts',
  'src/world/solids.ts',
  'src/core/gait.ts',
  'src/core/plan.ts',
  'src/world/acoustics.ts',
  'src/world/masking.ts',
  ...(await readdir('src/physical'))
    .filter((f) => f.endsWith('.ts'))
    .map((f) => 'src/physical/' + f),
]
const changed = Math.max(...(await Promise.all(inputs.map((f) => stat(f)))).map((s) => s.mtimeMs))
async function saved(s, prefix, rate) {
  const key = prefix + '-' + rate
  try {
    const info = await stat(key + '.json')
    if (info.mtimeMs < changed) return
    const { result, initial, restored } = JSON.parse(await readFile(key + '.json', 'utf8'))
    if (result?.tick !== (s.duration || 180) || !result.mechanisms || restored?.length !== 2) return
    const model = await readFile(key + '.xml', 'utf8')
    const p = new Playback(s, { rate })
    try {
      if (model !== p.w.spec.xml || JSON.stringify(initial) !== JSON.stringify(p.initial)) return
      for (const tick of restored) {
        const tape = JSON.parse(await readFile(key + '-at-' + tick + '.json', 'utf8'))
        if (
          tape.current?.tick !== tick ||
          tape.study !== s.fixture.name ||
          tape.engine !== version ||
          JSON.stringify(tape.clock) !== JSON.stringify(timing) ||
          JSON.stringify(tape.initial) !== JSON.stringify(initial) ||
          JSON.stringify(tape.settings) !== JSON.stringify(p.settings)
        )
          return
      }
      return { ...result, restored }
    } finally {
      p.free()
    }
  } catch (error) {
    if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error
  }
}
async function run(s, prefix, rate) {
  if (options.available || options.resume) {
    const previous = await saved(s, prefix, rate)
    if (previous || options.available) return previous
  }
  return measure(s, prefix, rate)
}
for (const [i, s] of studies.entries()) {
  const name = s.fixture.name
  const base =
    String(i + 1).padStart(2, '0') + '-' + name.replace(/[^a-z0-9]+/gi, '-').toLowerCase()
  const a = await run(s, dir + '/' + base, rates[0])
  if (!a) continue
  const b = await run(s, dir + '/' + base, rates[1])
  if (!b) continue
  const flags = signals(a, b)
  cases.push({ name, base, a, b, flags, index: i })
  console.log(
    name,
    '· rise',
    mm(a.rise),
    '· slip',
    a.slips.map(mm).join('/'),
    '· depth',
    mm(a.peakDepth),
    '·',
    flags.join(', '),
  )
}
if (!cases.length) throw Error('No complete pairs match this build. Run npm run body:measure.')
for (const item of cases) {
  const s = studies[item.index]
  const prefix = dir + '/' + item.base
  const a = await run(s, prefix, reference[0])
  if (!a) continue
  const b = await run(s, prefix, reference[1])
  if (!b) continue
  item.reference = { a, b, flags: signals(a, b) }
  if (item.flags.length || item.reference.flags.length) {
    item.fine = await run(s, prefix, 1920)
    console.log('Sensitivity', item.name, item.flags, item.reference.flags)
  }
}
await save(dir + '/results.json', { version, timing, limits, rates, reference, cases })
await import('./body-report.mjs')
