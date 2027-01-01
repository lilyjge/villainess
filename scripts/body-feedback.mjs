// Offline grades. The delayed controller never receives these measurements.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { feedbackCases as cases } from '../src/content/balance.ts'
import { start } from '../src/content/physical.ts'
import { angle } from '../src/core/plan.ts'
import { baseRate, hz, sub, yaw } from '../src/physical/schema.ts'
import { version } from '../src/physical/world.ts'

const mm = (v) => Math.round(1000 * v)
const degrees = (v) => Math.round((v * 1800) / Math.PI) / 10
function run(name, rate, delay) {
  const s = cases[name]()
  const person = s.fixture.people[0]
  person.balance = delay === null ? 'joints' : 'delayed'
  if (delay !== null) person.senseDelay = delay
  s.fixture.substeps = rate / hz
  const w = start(s)
  try {
    const initial = w.at('p0_Hips')
    let low = Infinity,
      load = Infinity,
      tilt = 0,
      away = 0
    while (w.tick < s.duration) {
      w.step()
      const [x, , z] = w.orientation('p0_Hips')
      tilt = Math.max(tilt, 2 * Math.asin(Math.min(1, Math.hypot(x, z))))
      const hip = w.at('p0_Hips')
      low = Math.min(low, hip[1])
      away = Math.max(away, Math.abs(hip[0] - initial[0]))
      if (name === 'carry' && w.tick >= 130) load = Math.min(load, w.at('loose1')[1])
      assert(w.rigs[0].aid.every((q) => q === 0))
      assert(w.data.qfrc_applied.every((q) => q === 0))
      if (delay !== null && w.tick > delay)
        assert.equal(w.balanceReading(0).tick, w.tick - 1 - delay)
    }
    const [x, y, z, q] = w.orientation('p0_Hips')
    const heading = Math.atan2(2 * (x * z + q * y), 1 - 2 * (x * x + y * y))
    const [left, , forward] = yaw(sub(w.at('p0_Hips'), initial), -(person.yaw ?? 0))
    return {
      name,
      baseHz: rate,
      mode: person.balance,
      delayTicks: delay,
      ticks: w.tick,
      leftMm: mm(left),
      forwardMm: mm(forward),
      turnDeg: degrees(angle(heading - (person.yaw ?? 0))),
      lowestPelvisMm: mm(low),
      finalPelvisMm: mm(w.at('p0_Hips')[1]),
      maxTiltDeg: degrees(tilt),
      fell: low < 0.4 * (person.scale ?? 1),
      recoveries: w.commands.filter((c) => c.source === 'recovery').map((c) => c.at),
      ...(name === 'carry' ? { maxLeftTravelMm: mm(away), lowestLoadMmAfter130: mm(load) } : {}),
    }
  } finally {
    w.free()
  }
}

const rows = []
for (const name of Object.keys(cases)) {
  for (const rate of [baseRate, baseRate * 2]) {
    const delays = name === 'reachTurn' ? [null, 0, 1, 3, 6, 12] : [null, 1]
    for (const delay of delays) rows.push(run(name, rate, delay))
  }
}
const path = 'test-results/body/feedback.json'
await mkdir('test-results/body', { recursive: true })
await writeFile(path, JSON.stringify({ version, tickHz: hz, rows }, null, 2) + '\n')
console.log(`${rows.length} balance trials saved to ${path}`)
