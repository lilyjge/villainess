// Offline measurements of real motion. Everything here is spectator-only.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { combined, comparison, recovery, returnTrip, modes } from '../src/content/balance.ts'
import { start, lift, tray, walkTrial } from '../src/content/physical.ts'
import { configure } from '../src/lab/playback.ts'
import { PhysicalWorld, version } from '../src/physical/world.ts'
import { baseRate, hz, sub, yaw, xyz } from '../src/physical/schema.ts'
import { angle } from '../src/core/plan.ts'
import { mj } from '../src/physical/mj.ts'
import { support } from '../src/physical/contact.ts'
import { soles } from './body-soles.mjs'

const dir = 'test-results/body'
await mkdir(dir, { recursive: true })
const rates = [baseRate, 2 * baseRate]
const mm = (x) => Math.round(x * 1000)
const degrees = (x) => (x * 180) / Math.PI

// The sole and toe colliders are oriented boxes. A lifted heel alone
// doesn't count as a step. Both boxes must be clear of the floor.
function clearance(w, i, side) {
  const { model: m, data: d } = w
  return Math.min(
    ...['Foot', 'Toe'].map((part) => {
      const g = m.body_geomadr[w.body('p' + i + '_' + part + '_' + side)]
      assert.equal(m.geom_type[g], mj.mjtGeom.mjGEOM_BOX.value)
      const size = xyz(m.geom_size, g)
      return (
        d.geom_xpos[3 * g + 1] -
        size.reduce((sum, half, k) => sum + half * Math.abs(d.geom_xmat[g * 9 + 3 + k]), 0)
      )
    }),
  )
}

function sample(w, i, buffer) {
  const r = w.rigs[i],
    d = w.data
  const name = 'p' + i + '_Hips'
  const [x, y, z, q] = w.orientation(name)
  const { weight, slip } = soles(w, buffer, i)
  return {
    tick: w.tick,
    hip: w.at(name),
    weight,
    slip,
    clearance: ['L', 'R'].map((side) => clearance(w, i, side)),
    tilt: degrees(2 * Math.asin(Math.min(1, Math.hypot(x, z)))),
    heading: Math.atan2(2 * (x * z + q * y), 1 - 2 * (x * x + y * y)),
    speed: Math.hypot(...d.qvel.subarray(r.v, r.v + 3)),
    spin: Math.hypot(...d.qvel.subarray(r.v + 3, r.v + 6)),
    effort: Math.max(...r.axes.map((a) => Math.abs(d.actuator_force[a.u]) / a.effort)),
    aid: Math.hypot(...r.aid),
  }
}

function result(w, i, rows, release) {
  const first = rows[0],
    last = rows.at(-1)
  const peak = (key) => Math.max(...rows.map((r) => r[key]))
  const mode = w.fixture.people[i].balance ?? 'assisted'
  assert(peak('effort') <= 1)
  if (mode !== 'assisted') assert.equal(peak('aid'), 0)
  const [left, , forward] = yaw(sub(last.hip, first.hip), -first.heading)
  const low = Math.min(...rows.map((r) => r.hip[1]))
  const fell = low < 0.4 * w.rigs[i].scale
  // Require a continuous quiet tail of at least half a second. Count from
  // the last requested stride or push, including time spent recovering.
  const moving = rows.findLast(
    (r) => r.speed > 0.04 || r.spin > 0.15 || r.tilt > 5 || r.weight.some((n) => n < 10),
  )
  const rest = Math.max(release, (moving?.tick ?? 0) + 1)
  const settled = !fell && last.tick - rest >= hz / 2 ? (rest - release) / hz : null
  const feet = [0, 1].map((side) => {
    let swinging = false,
      landings = 0,
      slip = 0,
      lift = 0
    for (const r of rows) {
      slip += r.slip[side] / hz
      if (r.weight[1 - side] > 10 && r.weight[side] < 10) {
        lift = Math.max(lift, r.clearance[side])
        if (r.clearance[side] > 0.01) swinging = true
      }
      if (swinging && r.weight[side] > 10) {
        landings++
        swinging = false
      }
    }
    return { landings, slip, lift }
  })
  const drift = Math.max(
    ...rows
      .slice(-hz / 2 - 1)
      .map((r) => Math.hypot(last.hip[0] - r.hip[0], last.hip[2] - r.hip[2])),
  )
  return {
    actor: i,
    mode,
    fell,
    low,
    settled,
    drift,
    feet,
    left,
    forward,
    turn: degrees(angle(last.heading - first.heading)),
    tilt: peak('tilt'),
    aid: peak('aid'),
    effort: peak('effort'),
    recovery: w.commands.filter((c) => c.actor === i && c.source === 'recovery').map((c) => c.at),
  }
}

function measure(s, rate, balance) {
  const study = configure(s, { rate, balance })
  const w = start(study),
    buffer = new mj.DoubleBuffer(6)
  try {
    const release = Math.max(
      0,
      ...s.disturbances.map((p) => p.tick + p.duration),
      ...s.commands.filter((c) => c.kind === 'step').map((c) => c.at + c.duration),
    )
    const rows = w.rigs.map((_, i) => [sample(w, i, buffer)])
    const loads = []
    const heights = w.fixture.objects ? [w.fixture.objects.map((_, i) => w.at('loose' + i)[1])] : []
    let checkpoint, firstContact
    const saveAt = s.disturbances.length ? s.disturbances[0].tick + 3 : Math.floor(s.duration / 3)
    const owners = Array.from(w.model.geom_bodyid, (id) => w.names[id].match(/^p(\d+)_/)?.[1])
    while (w.tick < s.duration) {
      w.step()
      for (const hit of w.impacts) {
        const a = owners[hit.a],
          b = owners[hit.b]
        if (a !== undefined && b !== undefined && a !== b) firstContact ??= w.tick
      }
      rows.forEach((r, i) => r.push(sample(w, i, buffer)))
      if (w.fixture.objects) heights.push(w.fixture.objects.map((_, i) => w.at('loose' + i)[1]))
      if (w.tick === saveAt) checkpoint = w.save()
      if (w.tick === 276 && w.fixture.objects)
        for (const [j, p] of w.fixture.objects.entries()) loads.push(sub(w.at('loose' + j), p.at))
    }
    // The side-by-side comparisons must be isolated. In ordinary rooms
    // participants can collide. Preserve the onset of such interference.
    if (!balance) assert.equal(firstContact, undefined, s.fixture.name + ' · bodies touched')
    const copy = new PhysicalWorld(study.fixture, checkpoint)
    try {
      copy.advance(w.tick - checkpoint.tick)
      assert.deepEqual(copy.save(), w.save())
    } finally {
      copy.free()
    }
    const bodies = rows.map((r, i) => result(w, i, r, release))
    console.log(
      s.fixture.name,
      rate,
      ...bodies.map(
        (b) => b.mode + ' ' + (b.fell ? 'fell' : [mm(b.left), mm(b.forward)].join('/') + ' mm'),
      ),
    )
    return {
      study,
      rate,
      balance,
      checkpoint,
      bodies,
      loads,
      heights,
      supports: w.fixture.objects?.map((_, i) => support(w, i)),
      rows,
      firstContact,
      commands: w.commands,
    }
  } finally {
    buffer.delete()
    w.free()
  }
}

const cases = []
for (const study of [comparison(175), comparison(300), recovery(), comparison()])
  for (const rate of rates) cases.push(measure(study, rate))
for (const study of [combined(), walkTrial(), tray(), lift(), returnTrip()])
  for (const rate of rates) for (const mode of modes) cases.push(measure(study, rate, mode))
await writeFile(dir + '/balance.json', JSON.stringify({ version, rates, cases }))
