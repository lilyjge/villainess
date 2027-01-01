// Spectator measurements only. No gate plane, object pose or test result
// goes into the controller or its delayed observations.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { passageClock, passageStudies } from '../src/content/passage.ts'
import { start } from '../src/content/physical.ts'
import { hall } from '../src/core/plan.ts'
import { reactions } from '../src/physical/contact.ts'
import { baseRate, centre, hz, sub, xyz } from '../src/physical/schema.ts'
import { PhysicalWorld, version } from '../src/physical/world.ts'

const mm = (n) => Math.round(n * 1000)
const { resume } = passageClock
const bookmark = resume - 15

function grasp(w) {
  const points = [...reactions(w, 0)].filter(([part]) => /^p0_.+_R$/.test(part))
  return {
    thumb: points.some(([part]) => part.includes('Thumb')),
    fingers: points.some(([part]) => /Index|Middle|Ring|Little/.test(part)),
    upN: Number(points.reduce((sum, [, force]) => sum + force[1], 0).toFixed(3)),
  }
}

function measure(study, rate) {
  const s = structuredClone(study)
  s.fixture.substeps = rate / hz
  const w = start(s)
  let replay
  try {
    const west = s.fixture.people[0].yaw === -Math.PI / 2
    const pastGate = ([x, , z]) => (west ? x + 2.65 : hall.arch.z - z)
    const startDistance = pastGate(w.at('p0_Hips'))
    const load = w.body('loose0')
    // A conservative test even while rotating. The entire bounding sphere
    // of the free shape must clear the plane, not just the wrist or pelvis.
    const radius = w.model.geom_rbound[w.model.body_geomadr[load]]
    const first = w.commands.find((c) => c.kind === 'step')
    const panel = s.fixture.panels?.[0]
    const screen =
      panel &&
      w.geomNames.findIndex(
        (_, g) => Math.hypot(...sub(xyz(w.data.geom_xpos, g), centre(panel))) < 1e-7,
      )
    if (panel) assert(screen >= 0)
    const sample = () => ({
      behindGateMm: mm(pastGate(w.at('loose0'))),
      loadHeightMm: mm(w.at('loose0')[1]),
      pelvisHeightMm: mm(w.at('p0_Hips')[1]),
      travelMm: mm(pastGate(w.at('p0_Hips')) - startDistance),
      ...grasp(w),
    })
    let low = Infinity,
      pelvis = Infinity,
      drift = 0,
      missing = 0
    let padContact, pauseAt, pause, crossedAt, impact
    while (w.tick < s.duration) {
      w.step()
      assert(w.data.qfrc_applied.every((n) => n === 0))
      if (w.tick < first.at) continue
      const p = w.at('loose0')
      low = Math.min(low, p[1])
      pelvis = Math.min(pelvis, w.at('p0_Hips')[1])
      padContact = grasp(w)
      if (!padContact.thumb || !padContact.fingers) missing++
      if (!crossedAt && pastGate(p) > radius) crossedAt = w.tick
      if (panel && !impact) {
        const hit = w.impacts.find((c) => c.a === screen || c.b === screen)
        if (hit) {
          const other = hit.a === screen ? hit.b : hit.a
          impact = {
            tick: w.tick,
            body: w.names[w.model.geom_bodyid[other]],
            peakN: Math.round(hit.peak),
          }
        }
      }
      if (w.tick === resume - hz / 2) pauseAt = p
      if (pauseAt && w.tick <= resume) drift = Math.max(drift, Math.hypot(...sub(p, pauseAt)))
      if (w.tick === resume) pause = sample()
      if (w.tick === bookmark) {
        const snapshot = JSON.parse(JSON.stringify(w.save()))
        replay = new PhysicalWorld(snapshot.fixture, snapshot)
      }
    }
    replay.advance(s.duration - bookmark)
    const identical = JSON.stringify(replay.save()) === JSON.stringify(w.save())
    assert(identical, 'Replay mismatch in ' + s.fixture.name + ' at ' + rate)
    return {
      name: s.fixture.name,
      baseHz: rate,
      pause,
      final: sample(),
      pauseDriftMm: mm(drift),
      clearAt: crossedAt ?? null,
      radiusMm: mm(radius),
      firstScreenImpact: impact ?? null,
      lowestLoadMm: mm(low),
      lowestPelvisMm: mm(pelvis),
      ticksWithoutOpposition: missing,
      recoveries: w.commands.filter((c) => c.source === 'recovery').length,
      identical,
    }
  } finally {
    replay?.free()
    w.free()
  }
}

const results = []
for (const s of passageStudies) {
  for (const rate of [baseRate, baseRate * 2]) {
    const row = measure(s, rate)
    results.push(row)
    console.log(
      row.name,
      rate,
      'Hz',
      row.final.behindGateMm,
      'mm past gate, lowest load',
      row.lowestLoadMm,
      'mm',
    )
  }
}
const path = 'test-results/body/passage.json'
await mkdir('test-results/body', { recursive: true })
await writeFile(
  path,
  JSON.stringify({ version, tickHz: hz, bookmark, ...passageClock, results }, null, 2) + '\n',
)
console.log('Saved', path)
