import assert from 'node:assert/strict'
import { test } from 'node:test'
import { anatomyStudy, angles } from '../src/content/anatomy.ts'
import { exercises, sample } from '../src/lab/exercises.ts'
import { Playback, catalogue, configure, open } from '../src/lab/playback.ts'
import { adult } from '../src/physical/human/body.ts'
import { rad } from '../src/physical/human/segments.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { Senses } from '../src/physical/senses.ts'

test('a box and a sphere independently obstruct the same finger, load the wrist and release', () => {
  for (const shape of ['sphere', undefined] as const) {
    const readings: number[] = []
    for (const substeps of [8, 12, 24]) {
      // Put a small surface in the free path of a single finger. The
      // occupant sends exactly the same three requests in both fixtures.
      const w = new PhysicalWorld({
        name: 'pad',
        people: [adult()],
        substeps,
        objects: [{ at: [0.188, 0.703, 0.049], size: [0.009, 0.009, 0.009], shape, fixed: true }],
      })
      try {
        const senses = new Senses(w)
        const step = (n: number) => {
          for (let k = 0; k < n; k++) {
            w.step()
            senses.sample(w)
          }
        }
        const tip = () => senses.read(0).body!.touch.filter((t) => t.segment === 'IndexTip_L')
        step(6)
        // A held finger settles where the motor balances passive tension.
        const baseline = w.joint('p0_index_L')
        assert(Math.abs(baseline / rad - 7) < 1)
        assert(!tip().length)
        for (const [joint, value] of Object.entries(
          angles({ index: 46, indexPIP: 42, indexTip: 25 }, 'L'),
        ))
          assert(
            w.request(0, {
              kind: 'joint',
              mode: 'position',
              joint,
              value,
              fade: 48,
              duration: 160,
            }),
          )
        step(60)
        const force = tip().reduce((sum, s) => sum + s.newtons, 0)
        assert(force > 4 && force < 15)
        assert(
          tip().every(
            (t) => t.kPa > 0 && t.shear && t.normal && t.slip && Math.hypot(...t.slip) < 0.01,
          ),
        )
        assert(w.joint('p0_index_L') < 43 * rad)
        assert(w.joint('p0_wrist_L') < -0.5 * rad)
        assert(Math.abs(w.joint('p0_wrist_R')) < 0.2 * rad)
        readings.push(force)
        for (let j = 0; j < 3; j++) assert(w.cancel(j))
        step(35)
        assert(!tip().length)
        assert(Math.abs(w.joint('p0_index_L') - baseline) < 0.02 * rad)
      } finally {
        w.free()
      }
    }
    assert(Math.max(...readings) - Math.min(...readings) < 0.1, JSON.stringify(readings))
  }
})

test('the same joint targets can stop at different contacts when the thumb starts later', () => {
  const compare = (name: string) => {
    const p = new Playback(anatomyStudy)
    try {
      p.advance(4)
      const e = exercises.find((ex) => ex.label === name)!
      const moves = sample(p.w, 0, 'L', e)
      assert(moves.every((m) => m.order.kind === 'joint' && p.send(0, m.order, m.delay)))
      p.advance(80)
      const hits = p.w.impacts.map((h) =>
        [h.a, h.b].map((g) => p.w.names[p.w.model.geom_bodyid[g]]),
      )
      const index = hits.find((pair) => pair.includes('p0_IndexTip_L'))
      assert(index)
      const saved = p.archive()
      p.seek(7)
      p.seek(saved.current.tick)
      assert.deepEqual(p.w.save(), saved.current)
      return { index, goals: moves.map((m) => m.order) }
    } finally {
      p.free()
    }
  }
  const early = compare('Curl together'),
    late = compare('Curl, then fold thumb')
  assert.deepEqual(early.goals, late.goals)
  assert(early.index.includes('p0_ThumbTip_L'))
  assert(late.index.includes('p0_Hand_L'))
})

test('a room can be reused with direct joints and no recorded skills or pushes', () => {
  const s = catalogue.find((s) => s.fixture.name === 'Pass a loaded tray')!
  const original = structuredClone(s)
  const p = new Playback(s, { adult: true, rate: 480, senseDelay: 3 })
  try {
    const w = p.w
    assert(w.fixture.people.every((x) => x.anatomy === 'adult' && x.balance === 'off'))
    assert.deepEqual(w.fixture.objects, s.fixture.objects)
    assert.deepEqual(w.fixture.tables, s.fixture.tables)
    assert.deepEqual(w.commands, [])
    assert.deepEqual(w.loads, [])
    assert(!p.duration && !w.drive(0).balance && !w.drive(0).recover)
    assert(
      p.send(
        0,
        { kind: 'joint', joint: 'wrist_R', mode: 'velocity', value: 1, cap: 0.35, duration: 22 },
        3,
      ),
    )
    p.advance(15)
    const replay = open(JSON.parse(JSON.stringify(p.archive())))
    try {
      p.advance(17)
      replay.advance(17)
      assert.deepEqual(replay.w.save(), p.w.save())
      assert.deepEqual(replay.senses.read(0), p.senses.read(0))
    } finally {
      replay.free()
    }
    assert.deepEqual(s, original)
  } finally {
    p.free()
  }
  assert.throws(() => configure(s, { adult: 1 as unknown as boolean }), /body setting/)
})
