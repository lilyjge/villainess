// Keep the physical target, posture, gaze and normalized closure identical
// when changing the hand. Measure work on the right digits at tick boundaries.
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { version } from '../src/physical/world.ts'
import { hz, baseRate } from '../src/physical/schema.ts'
import { skinDigit } from '../src/physical/hand.ts'
import { start } from '../src/content/physical.ts'
import { graspStudies } from '../src/content/grasp.ts'

const hold = 276,
  last = 315
function measure(study, rate) {
  const s = structuredClone(study)
  s.fixture.substeps = rate / hz
  const w = start(s)
  try {
    const descend = s.commands.filter((c) => c.kind === 'reach')[1].at
    const targets = s.fixture.objects.map((item, i) => ({
      body: w.body('loose' + i),
      y: item.at[1],
      held: 0,
      min: Infinity,
    }))
    const axes = w.rigs[0].axes.filter((a) => skinDigit.test(a.child) && a.child.endsWith('_R'))
    assert.equal(axes.length, s.fixture.people[0].fingers ? 15 : 2)
    let total = 0,
      desk = 0,
      peak = 0,
      deskTick = null
    while (w.tick < last) {
      w.step()
      const id = w.model.geom_bodyid
      const forces = w.data.actuator_force,
        velocities = w.data.qvel
      for (const a of axes) total += Math.abs(forces[a.u] * velocities[a.v]) / hz
      for (const hit of w.impacts) {
        const a = id[hit.a],
          b = id[hit.b]
        const finger = (k) => w.names[k].startsWith('p0_') && skinDigit.test(w.names[k].slice(3))
        if (!finger(a) && !finger(b)) continue
        const other = finger(a) ? b : a
        if (w.tick <= descend && other === 0 && hit.peak > desk) {
          desk = hit.peak
          deskTick = w.tick
        }
        if (targets.some((t) => t.body === other)) peak = Math.max(peak, hit.peak)
      }
      if (w.tick <= hold - 30 || w.tick > hold) continue
      for (const [i, t] of targets.entries()) {
        const rise = w.at('loose' + i)[1] - t.y
        t.min = Math.min(t.min, rise)
        if (rise <= 0.1) continue
        let thumb = false,
          fingers = false
        for (const c of w.contacts) {
          const a = id[c.a],
            b = id[c.b]
          if (c.force <= 0.1 || (a !== t.body && b !== t.body)) continue
          const name = w.names[a === t.body ? b : a]
          if (!name.startsWith('p0_') || !name.endsWith('_R') || !skinDigit.test(name.slice(3)))
            continue
          if (name.startsWith('p0_Thumb')) thumb = true
          else fingers = true
        }
        if (thumb && fingers) t.held++
      }
    }
    assert.deepEqual(w.gaps, [])
    return {
      name: s.fixture.name,
      baseHz: rate,
      digitAxes: axes.length,
      earlyPeakN: +desk.toFixed(2),
      deskTick,
      peakOnLoadN: +peak.toFixed(2),
      workJ: +total.toFixed(3),
      minRiseMm: targets.map((t) => Math.round(t.min * 1000)),
      opposedAndRaisedTicks: targets.map((t) => t.held),
    }
  } finally {
    w.free()
  }
}

const results = []
for (const [i, study] of graspStudies.entries()) {
  if (i % 2) assert.deepEqual(study.commands, graspStudies[i - 1].commands)
  for (const rate of [baseRate, 2 * baseRate]) {
    const row = measure(study, rate)
    results.push(row)
    console.log(
      row.name,
      rate,
      row.earlyPeakN,
      'N on approach',
      row.minRiseMm,
      'mm',
      row.workJ,
      'J',
    )
  }
}
await mkdir('test-results/body', { recursive: true })
await writeFile(
  'test-results/body/hands.json',
  JSON.stringify({ version, tickHz: hz, hold, last, results }, null, 2) + '\n',
)
