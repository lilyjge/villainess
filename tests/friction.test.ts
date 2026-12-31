import { test } from 'node:test'
import assert from 'node:assert/strict'
import { earlierTray, lift, start, surface, tray } from '../src/content/physical.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { hz } from '../src/physical/schema.ts'
import { support } from '../src/physical/contact.ts'

// Measure slow drift for much longer than a demonstration. Slide distances,
// breakaway, rolling and available shear are independently tested in dynamics.
const hold = 30 * hz

test('a sub-threshold pull stays within half a millimetre over 30 seconds', (t) => {
  for (const noSlip of [false, true]) {
    const w = new PhysicalWorld({
      name: 'Static friction',
      people: [],
      noSlip,
      objects: [{ at: [0, 0.05, 0], size: [0.28, 0.1, 0.28], kg: 1, mu: 0.36 }],
    })
    try {
      w.advance(30)
      const x = w.at('loose0')[0]
      w.disturb('loose0', [5.5, 0, 0], hold)
      let worst = 0
      for (let i = 0; i < hold; i++) {
        w.step()
        worst = Math.max(worst, Math.abs(w.at('loose0')[0] - x))
      }
      t.diagnostic(
        'NoSlip ' + (noSlip ? 'on' : 'off') + ' · peak motion ' + (1000 * worst).toFixed(3) + ' mm',
      )
      assert(noSlip ? worst < 0.0005 : worst > 0.01)
    } finally {
      w.free()
    }
  }
})

test('resting holds limit creep while the same slippery object still escapes the grip', (t) => {
  for (const s of [lift(), surface(), surface(true)]) {
    // Extend the same holds without changing any motor or friction values.
    for (const c of s.commands) c.duration = 40 * hz
    const w = start(s)
    try {
      w.advance(300)
      const height = () => w.at('loose0')[1]
      const initial = height()
      if (s.fixture.objects![0].mu === 0.025) {
        assert(initial < 1.03 && support(w, 0).every((name) => !name.startsWith('p')))
        continue
      }
      assert(initial > 1.18)
      let worst = 0
      for (let tick = 0; tick < hold; tick++) {
        w.step()
        worst = Math.max(worst, Math.abs(height() - initial))
      }
      t.diagnostic(s.fixture.name + ' · peak motion ' + (1000 * worst).toFixed(3) + ' mm')
      assert(worst < 0.001)
      assert.deepEqual(support(w, 0).sort(), ['p0_Fingers_R', 'p0_Thumb_R'])
      w.request(0, { kind: 'grip', strength: 0, side: 'R', duration: 100, fade: 15 })
      w.advance(75)
      assert(height() < 1.05)
    } finally {
      w.free()
    }
  }
})

test('the earlier spill remains reproducible and distinct from a cylinder tipping on the tray', () => {
  const current = tray(true),
    earlier = earlierTray()
  assert.deepEqual(current.commands, earlier.commands)
  assert.deepEqual(current.fixture.objects, earlier.fixture.objects)
  for (const s of [current, earlier])
    for (const substeps of [12, 24]) {
      const w = start({ ...s, fixture: { ...s.fixture, substeps } })
      try {
        w.advance(313)
        const toe = w.impacts.some((c) => {
          const pair = [c.a, c.b].map((g) => w.names[w.model.geom_bodyid[g]])
          return pair.includes('loose1') && pair.includes('p0_Toe_L')
        })
        assert.equal(toe, s === earlier && substeps === 12)
        w.advance(s.duration - w.tick)
        const [x, , z] = w.orientation('loose1')
        assert(Math.abs(1 - 2 * (x * x + z * z)) < 0.02)
        assert.equal(support(w, 1).includes('loose0'), s === current)
        assert.equal(w.at('loose1')[1] > 1, s === current)
      } finally {
        w.free()
      }
    }
})
