// Headless spectator grades. Every trial uses the lab's recorded motor inputs.
// Pair peaks span all substeps. Motor torques, grip and poses sample at 60 Hz.
// Pass --resume to keep completed rows and --limit=4 to run a small batch.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rename, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { start } from '../src/content/physical.ts'
import { clearance, dexterity, glance, handoff, slipping } from '../src/content/manipulation.ts'
import { cordStudies } from '../src/content/cord.ts'
import { overheadStudies } from '../src/content/overhead.ts'
import { pourStudies } from '../src/content/pour.ts'
import { seamStudies } from '../src/content/seams.ts'
import { releaseForHeat, temperatureStudies } from '../src/content/temperature.ts'
import { linkName } from '../src/physical/cord.ts'
import { local, reactions } from '../src/physical/contact.ts'
import { skinDigit } from '../src/physical/hand.ts'
import { baseRate, hz, sub, xyz } from '../src/physical/schema.ts'
import { Senses } from '../src/physical/senses.ts'
import { skin, slipping as slips } from '../src/physical/touch.ts'
import { version } from '../src/physical/world.ts'

const groups = {
  hand: [dexterity(), dexterity('brush'), dexterity('pair')],
  handoff: [handoff(), handoff(true)],
  size: [clearance(false), clearance(true)],
  slip: [slipping(false), slipping(), slipping(true, 3), slipping(true, 6)],
  eyes: [glance()],
  shelf: overheadStudies,
  cord: cordStudies,
  seam: seamStudies,
  heat: temperatureStudies,
  pour: pourStudies,
}
const mm = (n) => Math.round(1000 * n)
const round = (n) => Number(n.toFixed(3))
const degrees = (angle) => round((angle * 180) / Math.PI)
const turn = (a, b) =>
  degrees(2 * Math.acos(Math.min(1, Math.abs(a.reduce((dot, x, i) => dot + x * b[i], 0)))))

function grip(w, i) {
  const mask = new Map(),
    up = w.rigs.map(() => 0)
  for (const [name, force] of reactions(w, i)) {
    const owner = /^p(\d+)_(.+)$/.exec(name)
    if (!owner) continue
    const [, actor, part] = owner
    up[actor] += force[1]
    if (!skinDigit.test(part)) continue
    const key = actor + part.at(-1)
    mask.set(key, (mask.get(key) ?? 0) | (part.startsWith('Thumb') ? 1 : 2))
  }
  return { hands: [...mask.values()].filter((v) => v === 3).length, up }
}

function loadResult(w, { i, heights, opposedTicks, maxHands }) {
  const start = w.fixture.objects[i].at
  // Best height continuously maintained for half a second, including a
  // drop after a successful lift. A brief bounce alone cannot score here.
  let sustained = -Infinity
  for (let end = hz / 2; end <= heights.length; end++)
    sustained = Math.max(sustained, Math.min(...heights.slice(end - hz / 2, end)))
  return {
    i,
    peakRiseMm: mm(Math.max(...heights) - start[1]),
    sustainedRiseMm: mm(sustained - start[1]),
    endDeltaMm: sub(w.at('loose' + i), start).map(mm),
    opposedTicks,
    maxHands,
  }
}

function line(w) {
  const { links, length } = w.fixture.cords[0]
  const height = (position) => {
    const k = Math.min(links - 1, Math.floor(position))
    const name = linkName(0, k)
    return w.at(name)[1] + (w.data.xmat[9 * w.body(name) + 3] * (position - k) * length) / links
  }
  const ends = [height(0), height(links)]
  return {
    sagMm: mm(height(links / 2) - (ends[0] + ends[1]) / 2),
    endHeightsMm: ends.map(mm),
    pegTravelMm: mm(w.joint('leaf0')),
  }
}

// Count parcel centres between the actual inner faces, above the floor
// and below the rim, after transforming into the moving vessel frame.
function contents(w, name, vessel) {
  const id = w.body(name)
  const base = xyz(w.data.geom_xpos, w.model.body_geomadr[id])
  const inside = (axis) => {
    const wall = vessel.pieces.find((p) => p.at[axis] > 0)
    return wall.at[axis] - wall.size[axis] / 2
  }
  const xMax = inside(0),
    zMax = inside(2),
    floor = vessel.size[1] / 2
  const rim = floor + vessel.pieces[0].size[1]
  const captured = w.liquid.ids.filter((parcel) => {
    const [x, y, z] = local(w, id, sub(xyz(w.data.xpos, parcel), base))
    return Math.abs(x) < xMax && Math.abs(z) < zMax && y > floor && y < rim
  })
  return {
    count: captured.length,
    grams: round(1000 * captured.reduce((sum, k) => sum + w.model.body_mass[k], 0)),
  }
}

function measure(group, study, baseHz, name) {
  const s = structuredClone(study)
  const f = s.fixture
  f.substeps = baseHz / hz
  const w = start(s)
  try {
    const loads = f.objects.flatMap((o, i) =>
      o.fixed ? [] : [{ i, heights: [], opposedTicks: 0, maxHands: 0 }],
    )
    const movable = new Set(loads.map(({ i }) => 'loose' + i))
    const senses = group === 'heat' || group === 'slip' ? new Senses(w) : null
    const out = {}
    const yaw = [],
      bowl = []
    let peakHz = 0,
      peakPairN = 0,
      peakMotorNm = 0,
      motorUse = 0,
      peakDigitN = 0,
      peakOnLoadN = 0
    let bothUp = 0,
      fourHands = 0,
      reference,
      maxDrift = 0,
      firstHeat,
      peakSkinC = 0,
      maxLid = 0
    while (w.tick < s.duration) {
      w.step()
      const tick = w.tick
      peakHz = Math.max(peakHz, w.substeps * hz)
      const forces = w.data.actuator_force
      for (const rig of w.rigs) {
        assert(rig.aid.every((n) => n === 0))
        for (const a of rig.axes) {
          const torque = Math.abs(forces[a.u])
          peakMotorNm = Math.max(peakMotorNm, torque)
          motorUse = Math.max(motorUse, torque / a.effort)
        }
      }
      const bodies = w.model.geom_bodyid
      for (const hit of w.impacts) {
        peakPairN = Math.max(peakPairN, hit.peak)
        const names = [w.names[bodies[hit.a]], w.names[bodies[hit.b]]]
        if (!names.some((n) => /^p\d+_(Thumb|Index|Middle|Ring|Little)/.test(n))) continue
        // A digit can touch a desk edge, another finger or a thigh on
        // its way to the load. Do not report that impulse as grip force.
        if (hit.peak > peakDigitN) {
          peakDigitN = hit.peak
          out.peakDigitContact = { tick, names }
        }
        if (hit.peak > peakOnLoadN && names.some((n) => movable.has(n))) {
          peakOnLoadN = hit.peak
          out.peakLoadContact = { tick, names }
        }
        if (group === 'shelf' && names.includes('loose0')) out.hitTick ??= tick
      }
      for (const item of loads) {
        const { i } = item
        const { hands, up } = grip(w, i)
        item.heights.push(w.at('loose' + i)[1])
        item.maxHands = Math.max(item.maxHands, hands)
        if (hands) item.opposedTicks++
        if (group === 'handoff' && i === 0) {
          // Two people can oppose the rails while pulling in opposite directions.
          if (hands === 4) fourHands++
          if (up.every((n) => n > 0.1)) bothUp++
          if (tick === 201) out.netUpAt201N = up.map(round)
          if (tick === 269) out.receiverUpAt269N = round(up[1])
        }
      }
      senses?.sample(w)
      if (group === 'slip' && tick > s.disturbances[0].tick) {
        if (slips(skin(w, 0), 'R')) out.slipTick ??= tick
        const sample = senses.read(0).body
        if (sample && sample.tick > s.disturbances[0].tick && slips(sample.touch, 'R'))
          out.deliveredTick ??= tick
        if (w.drive(0).goals.thumb_R.source === 'slip correction') out.responseTick ??= tick
        if (tick === 300) out.riseAt300Mm = mm(w.at('loose0')[1] - f.objects[0].at[1])
      }
      if (group === 'heat') {
        const personal = senses.read(0)
        for (const t of personal.body?.touch ?? []) peakSkinC = Math.max(peakSkinC, t.skinC)
        if (releaseForHeat(personal)) firstHeat ??= tick
      }
      if (group === 'eyes') {
        yaw.push(w.joint('p0_eyeYaw'))
        if (tick === 65) reference = w.orientation('p0_Head')
        if (tick === 137) out.headTurnDeg = turn(reference, w.orientation('p0_Head'))
      }
      if (
        group === 'hand' &&
        s.commands.some((c) => c.kind === 'joint' && c.joint === 'wristRoll_R')
      ) {
        if (tick === 244) reference = w.orientation('loose0')
        if (tick === 315) out.brushTurnDeg = turn(reference, w.orientation('loose0'))
      }
      if (group === 'shelf' && tick >= s.commands[1].at) {
        const { side, wrist } = s.commands[0]
        maxDrift = Math.max(
          maxDrift,
          Math.abs(w.at('p0_Hand_' + side)[0] - wrist[0] * w.rigs[0].scale),
        )
      }
      if (group === 'pour') {
        maxLid = Math.max(maxLid, w.joint('lid0'))
        bowl.push(contents(w, 'loose0', f.objects[0]).count)
      }
    }
    assert(motorUse <= 1)
    if (group === 'slip')
      Object.assign(out, {
        delayTicks: f.people[0].senseDelay,
        responseTick: out.responseTick ?? null,
      })
    if (group === 'handoff')
      Object.assign(out, {
        fourHandsTicks: fourHands,
        bothNetUpTicks: bothUp,
        payloadRiseAt269Mm: mm(loads[1].heights[268] - f.objects[1].at[1]),
      })
    if (group === 'eyes')
      Object.assign(out, {
        yawSweepDeg: degrees(Math.max(...yaw) - Math.min(...yaw)),
        yawTurnDeg: degrees(Math.abs(yaw[64] - yaw[136])),
        endPitchDeg: degrees(w.joint('p0_eyePitch')),
      })
    if (group === 'shelf')
      Object.assign(out, { wristDriftMm: mm(maxDrift), hitTick: out.hitTick ?? null })
    if (group === 'cord') Object.assign(out, line(w))
    if (group === 'seam') {
      const { peak, broken } = w.bonds.state[0]
      Object.assign(out, {
        limitN: f.bonds[0].limitN,
        peakSeamN: round(peak),
        broken: broken ?? null,
      })
    }
    if (group === 'heat')
      Object.assign(out, {
        peakSkinC,
        endSkinC: round(
          Math.max(
            ...w.names.flatMap((n, i) => (n.startsWith('p0_') ? [w.thermal.degrees(i)] : [])),
          ),
        ),
        advisedTick: firstHeat ?? null,
        releaseTick: s.commands.find((c) => c.kind === 'grip' && c.strength === 0)?.at ?? null,
        endObjectC: round(w.thermal.degrees(w.body('loose0'))),
      })
    if (group === 'pour')
      Object.assign(out, {
        tipDeg: degrees(maxLid),
        parcels: w.liquid.ids.length,
        peakCaught: Math.max(...bowl),
        lastHalfSecondMin: Math.min(...bowl.slice(-hz / 2)),
        receiver: contents(w, 'loose0', f.objects[0]),
        source: contents(w, 'lid0', f.lids[0].part),
      })
    return {
      name,
      baseHz,
      group,
      ticks: w.tick,
      peakHz,
      peakPairN: round(peakPairN),
      peakDigitN: round(peakDigitN),
      peakOnLoadN: round(peakOnLoadN),
      peakMotorNm: round(peakMotorNm),
      peakMotorUsePct: round(100 * motorUse),
      recoveries: w.commands
        .filter((c) => c.source === 'recovery')
        .map((c) => ({ actor: c.actor, tick: c.at })),
      loads: loads.map((load) => loadResult(w, load)),
      ...out,
    }
  } finally {
    w.free()
  }
}

const { values } = parseArgs({
  options: { resume: { type: 'boolean' }, limit: { type: 'string' } },
})
const limit = values.limit === undefined ? Infinity : Number(values.limit)
assert(limit === Infinity || (Number.isSafeInteger(limit) && limit > 0))
const path = 'test-results/body/physical.json'
await mkdir('test-results/body', { recursive: true })
const hash = createHash('sha256').update(version).update(JSON.stringify(groups))
const files = (await readdir('src/physical'))
  .filter((n) => n.endsWith('.ts'))
  .sort()
  .map((n) => 'src/physical/' + n)
for (const file of [
  ...files,
  'src/core/gait.ts',
  'src/core/plan.ts',
  'src/content/physical.ts',
  'src/content/temperature.ts',
  import.meta.filename,
])
  hash.update(await readFile(file))
const stamp = hash.digest('hex')
const results = []
if (values.resume) {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'))
    if (saved.stamp === stamp) results.push(...saved.results)
  } catch (e) {
    if (e.code !== 'ENOENT') throw e
  }
}
let added = 0
for (const [group, studies] of Object.entries(groups))
  for (const s of studies) {
    const delay = s.fixture.people[0].senseDelay
    const name = s.fixture.name + (group === 'slip' && delay > 1 ? ' · ' + delay + ' ticks' : '')
    for (const rate of [baseRate, 2 * baseRate]) {
      if (added === limit || results.some((r) => r.name === name && r.baseHz === rate)) continue
      const row = measure(group, s, rate, name)
      results.push(row)
      await writeFile(
        path + '.tmp',
        JSON.stringify({ version, stamp, tickHz: hz, results }, null, 2) + '\n',
      )
      await rename(path + '.tmp', path)
      added++
      console.log(results.length, name, rate, 'Hz')
    }
  }
console.log(added, 'new rows,', results.length, 'total in', path)
