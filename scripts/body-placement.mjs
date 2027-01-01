// Score resolved inputs after the decision page is finished. Check every
// intervening tick, including the time the operator spent deciding.
import assert from 'node:assert/strict'
import { configure } from '../src/lab/playback.ts'
import { start } from '../src/content/physical.ts'
import { layouts, roomStudies, targetTrial } from '../src/content/operation.ts'

// These close-range trials start a grasp *before* the load is disturbed.
// Use the same operator and placement criteria as after a long walk.
export const recovery = { shift3: targetTrial(3), shift6: targetTrial(6) }
export const rooms = Object.fromEntries(layouts.map((layout, i) => [layout, roomStudies[i]]))
const scenarios = [...roomStudies, ...Object.values(recovery)]
import { PhysicalWorld, version } from '../src/physical/world.ts'

const mm = (n) => Math.round(1000 * n)
function releaseTime(decisions) {
  const place = decisions.find((d) => d.action === 'place')
  if (!place) return null
  const release = place.plan.find(({ input }) =>
    input.kind === 'grip'
      ? input.strength === 0
      : input.kind === 'joint' && /^thumb_/.test(input.joint) && input.value < 0,
  )
  assert(release, 'Release missing')
  return place.launch + release.after
}

export function placement(w, release) {
  const load = w.body('loose0')
  const [x, y, z] = w.fixture.objects[0].at
  const desk = w.fixture.tables[0],
    top = desk.y + desk.height
  let firstTouch = null,
    liftTick = null,
    lostTick = null,
    peakMm = 0
  let held = 0,
    longest = 0,
    away = 0
  const tail = []
  const first = w.tick
  let scored = 0
  return {
    sample() {
      assert.equal(w.tick, first + ++scored, 'Skipped a tick of the attempt')
      let contact = false,
        supported = false,
        thumb = 0,
        digits = 0
      const id = w.model.geom_bodyid
      for (const c of w.contacts) {
        if (c.force <= 0.1) continue
        const a = id[c.a],
          b = id[c.b]
        if (a !== load && b !== load) continue
        const other = a === load ? b : a
        if (
          other === 0 &&
          (a === load ? -1 : 1) * c.vector[1] > 0.1 &&
          Math.abs(c.point[1] - top) < 0.005 &&
          Math.abs(c.point[0] - desk.x) <= desk.width / 2 &&
          Math.abs(c.point[2] - desk.z) <= desk.depth / 2
        )
          supported = true
        const name = w.names[other]
        if (!name.startsWith('p0_')) continue
        contact = true
        const side = name.endsWith('_R') ? 1 : 2
        if (name.startsWith('p0_Thumb')) thumb |= side
        if (/^p0_(Index|Middle|Ring|Little)/.test(name)) digits |= side
      }
      if (contact) firstTouch ??= w.tick
      const p = w.at('loose0')
      const height = p[1] - y
      peakMm = Math.max(peakMm, mm(height))
      held = thumb & digits && height > 0.1 ? held + 1 : 0
      if (held) liftTick ??= w.tick
      longest = Math.max(longest, held)
      away = contact || supported ? 0 : away + 1
      if (liftTick && ((away >= 4 && (!release || w.tick < release)) || height < -0.04))
        lostTick ??= w.tick
      tail.push({ p, free: supported && !contact })
      if (tail.length > 30) tail.shift()
    },
    result() {
      const p = w.at('loose0')
      const distance = Math.hypot(p[0] - x, p[2] - z)
      const drift = Math.max(
        0,
        ...tail.map(({ p: q }) => Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])),
      )
      const resting = tail.length === 30 && tail.every((v) => v.free) && drift < 0.005
      assert.equal(scored, w.tick - first)
      return {
        scored,
        firstTouch,
        liftTick,
        lostTick,
        peakMm,
        longest,
        held: longest >= 30,
        resting,
        movedMm: mm(distance),
        driftMm: mm(drift),
        transfer: !!release && longest >= 30 && !lostTick && resting && distance >= 0.1,
      }
    },
  }
}

// The same walk often precedes all three arm interfaces. Cache at most
// the current room's approaches, only for byte-identical initial worlds
// and previous edits. Never share a tick of manipulation between grades.
export function roomReplay() {
  let initial
  const walks = new Map()
  return (archive, decisions) => {
    const { study, settings, edits, current } = archive
    const source = scenarios.find((s) => s.fixture.name === study)
    assert(source && archive.engine === version)
    const s = configure(source, settings)
    let w = start(s)
    try {
      const state = JSON.stringify(w.save())
      assert(state === JSON.stringify(archive.initial), 'Different starting state')
      if (initial !== state) {
        walks.clear()
        initial = state
      }
      const grasp = decisions.find((d) => d.action === 'grasp')
      const tick = grasp?.submitted ?? current.tick
      const prefix = edits.filter((e) => e.tick < tick)
      const key = JSON.stringify([tick, prefix])
      let cursor = 0
      const issue = () => {
        while (edits[cursor]?.tick === w.tick) {
          const e = edits[cursor++]
          assert(e.order && e.actor === 0 && w.request(e.actor, e.order, e.at))
        }
      }
      if (walks.has(key)) {
        const other = new PhysicalWorld(s.fixture, walks.get(key))
        w.free()
        w = other
        cursor = prefix.length
      } else {
        while (w.tick < tick) {
          issue()
          w.step()
        }
        walks.set(key, w.save())
      }
      const score = grasp ? placement(w, releaseTime(decisions)) : null
      while (w.tick < current.tick) {
        issue()
        w.step()
        score?.sample()
      }
      issue()
      assert.equal(cursor, edits.length)
      assert(JSON.stringify(w.save()) === JSON.stringify(current), 'Headless room replay failed')
      return {
        finalHipMm: mm(w.at('p0_Hips')[1]),
        ...(score?.result() ?? { scored: 0, held: false, transfer: false }),
      }
    } finally {
      w.free()
    }
  }
}
