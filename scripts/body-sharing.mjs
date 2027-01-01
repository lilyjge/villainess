// Measure signed vertical reactions on the free tray. These numbers are
// never supplied to either controller.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { sharingClock, sharingStudies } from '../src/content/sharing.ts'
import { start } from '../src/content/physical.ts'
import { reactions } from '../src/physical/contact.ts'
import { skinDigit } from '../src/physical/hand.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
import { PhysicalWorld, version } from '../src/physical/world.ts'

const { settle, interrupt, release, lower } = sharingClock
const round = (v) => Number(v.toFixed(3))
const fraction = 0.2

function sample(w) {
  const up = [0, 0],
    hands = new Map()
  let other = false,
    arm = false
  for (const [name, force] of reactions(w, 0)) {
    if (name === 'loose1') continue
    const person = /^p(\d+)_(.+)$/.exec(name)
    if (!person) {
      other = true
      continue
    }
    const [, actor, digit] = person
    up[actor] += force[1]
    if (!skinDigit.test(digit)) {
      arm = true
      continue
    }
    const hand = actor + digit.at(-1)
    hands.set(hand, (hands.get(hand) ?? 0) | (digit.startsWith('Thumb') ? 1 : 2))
  }
  return {
    tick: w.tick,
    up,
    opposing: [...hands]
      .filter(([, bits]) => bits === 3)
      .map(([key]) => key)
      .sort(),
    other,
    arm,
    trayMm: Math.round(w.at('loose0')[1] * 1000),
    loadMm: Math.round(w.at('loose1')[1] * 1000),
    onTray: reactions(w, 1).get('loose0')?.[1] > 0.1,
  }
}

function measure(original, baseHz) {
  const s = structuredClone(original)
  s.fixture.substeps = baseHz / hz
  const w = start(s)
  let replay
  try {
    assert.equal(w.model.neq, 0)
    assert.equal(w.loads.length, 0)
    const kg = [0, 1].map((i) => w.model.body_mass[w.body('loose' + i)])
    const weight = (kg[0] + kg[1]) * 9.81
    const window = [],
      samples = []
    let run = 0,
      longest = 0,
      receiverOnly = 0,
      desk
    while (w.tick < s.duration) {
      w.step()
      assert(w.data.qfrc_applied.every((n) => n === 0) && w.data.xfrc_applied.every((n) => n === 0))
      if (w.tick < settle) continue
      if (w.tick === interrupt - 4) {
        const tape = JSON.parse(JSON.stringify(w.save()))
        replay = new PhysicalWorld(tape.fixture, tape)
      }
      const row = sample(w)
      const airborne = !row.other && !row.arm && row.onTray
      if (w.tick < release) {
        window.push(row)
        const shared =
          airborne && row.opposing.length === 4 && row.up.every((f) => f > fraction * weight)
        run = shared ? run + 1 : 0
        longest = Math.max(longest, run)
      } else {
        if (row.other) desk ??= w.tick
        if (
          w.tick < lower &&
          airborne &&
          row.opposing.join() === '1L,1R' &&
          row.up[0] === 0 &&
          row.up[1] > 0.8 * weight
        )
          receiverOnly++
      }
      if ([interrupt - 4, release - 20, release + 30, s.duration].includes(w.tick))
        samples.push({ ...row, up: row.up.map(round) })
    }
    replay.advance(w.tick - replay.tick)
    const exact = JSON.stringify(w.save()) === JSON.stringify(replay.save())
    assert(exact, 'Sharing replay differs')
    const forces = w.rigs.map((_, i) => window.map((r) => r.up[i]))
    return {
      name: s.fixture.name,
      baseHz,
      kg: kg.map(round),
      weightN: round(weight),
      minUpN: forces.map((v) => round(Math.min(...v))),
      meanUpN: forces.map((v) => round(v.reduce((x, y) => x + y, 0) / v.length)),
      fourHandsTicks: window.filter((r) => r.opposing.length === 4).length,
      nonDigitTicks: window.filter((r) => r.arm).length,
      longestSharedTicks: longest,
      receiverOnlyTicks: receiverOnly,
      deskTick: desk ?? null,
      samples,
      exact,
    }
  } finally {
    replay?.free()
    w.free()
  }
}

const results = []
for (const s of sharingStudies)
  for (const rate of [baseRate, 2 * baseRate]) {
    const row = measure(s, rate)
    results.push(row)
    console.log(row.name, rate, 'Hz', row.meanUpN, 'N', row.longestSharedTicks, 'shared ticks')
  }
await mkdir('test-results/body', { recursive: true })
await writeFile(
  'test-results/body/sharing.json',
  JSON.stringify({ version, tickHz: hz, ...sharingClock, fraction, results }, null, 2) + '\n',
)
