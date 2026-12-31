import { test } from 'node:test'
import assert from 'node:assert/strict'
import { support, reactions, occlusion } from '../src/physical/contact.ts'
import { PhysicalWorld } from '../src/physical/world.ts'
import { moving } from '../src/content/practice.ts'
import {
  lift,
  surface,
  exchange,
  tray,
  trayPass,
  start,
  slide,
  lid,
  push,
  crossing,
  type Study,
} from '../src/content/physical.ts'
function check(s: Study, fn: (w: PhysicalWorld) => void) {
  const w = start(s)
  try {
    fn(w)
  } finally {
    w.free()
  }
}
function held(w: PhysicalWorld, actor: number, side: string) {
  const surfaces = reactions(w, 0)
  return ['Fingers', 'Thumb'].every((name) => surfaces.has('p' + actor + '_' + name + '_' + side))
}
test('free loads lift from rest between opposing fingers and lose support at release', () => {
  for (const study of [lift(), lift('box'), lift('cylinder', 0.15, 0.24), lift('cylinder', 11)]) {
    check(study, (w) => {
      const h = w.at('loose0')[1]
      w.advance(285)
      const success = w.at('loose0')[1] - h > 0.14
      assert.equal(success, ['Flat block', 'Cylinder'].includes(w.fixture.name))
      if (success) assert(held(w, 0, 'R'))
      assert.equal(w.model.neq, 0)
      w.advance(105)
      assert(!held(w, 0, 'R'))
      assert(Math.abs(w.at('loose0')[1] - h) < 0.006)
    })
  }
})
test('the same squeeze loses the same load when the object surface is slick', () => {
  for (const shape of ['box', 'cylinder'] as const) {
    const rough = surface(false, shape)
    const slick = surface(true, shape)
    assert.deepEqual(rough.commands, slick.commands)
    for (const s of [rough, slick]) {
      check(s, (w) => {
        const h = w.at('loose0')[1]
        w.advance(182)
        assert(held(w, 0, 'R'))
        w.advance(100)
        const rise = w.at('loose0')[1] - h
        assert(s === rough ? rise > 0.15 : Math.abs(rise) < 0.005)
        assert.equal(held(w, 0, 'R'), s === rough)
      })
    }
  }
})
test('grip pressure can load the table before tangential forces bear the weight', () => {
  check(surface(), (w) => {
    const weight = 1.25 * 9.81
    w.advance(182)
    const contacts = reactions(w, 0)
    const [table] = support(w, 0)
    assert(held(w, 0, 'R') && table.startsWith('fixed'))
    assert.equal(support(w, 0).length, 1)
    assert(contacts.get(table)![1] > weight)
    w.advance(103)
    const forces = reactions(w, 0)
    assert.deepEqual(support(w, 0).sort(), ['p0_Fingers_R', 'p0_Thumb_R'])
    const fingers = forces.get('p0_Fingers_R')!,
      thumb = forces.get('p0_Thumb_R')!
    assert(Math.abs(fingers[1] + thumb[1] - weight) < 0.05)
    assert(fingers[0] * thumb[0] < 0 && Math.abs(fingers[0] + thumb[0]) < 0.05)
  })
})
test('both hands carry a board under an independently supported loose cylinder', () => {
  check(tray(), (w) => {
    w.advance(288)
    assert(held(w, 0, 'L') && held(w, 0, 'R'))
    assert(support(w, 1).includes('loose0'))
    assert(w.at('loose1')[0] > 0.13 && w.at('loose1')[1] > 1.15)
  })
})
test('handoff passes through shared contact, single support, then release and replay', () => {
  for (const s of [trayPass(), trayPass(true), exchange(), exchange(true)])
    check(s, (w) => {
      const two = (w.fixture.objects?.length ?? 0) > 1
      const miss = s.fixture.name === 'Early release' || s.fixture.name === 'Missed handoff'
      w.advance(two ? 201 : 174)
      if (!miss) {
        assert(held(w, 0, 'R') && held(w, 1, 'L'))
        if (two) assert(held(w, 0, 'L') && held(w, 1, 'R'))
      }
      const save = JSON.parse(JSON.stringify(w.save()))
      const other = new PhysicalWorld(w.fixture, save)
      try {
        w.advance(60)
        other.advance(60)
        assert.deepEqual(other.save(), w.save())
        assert(!held(w, 0, 'R'))
        assert.equal(held(w, 1, 'L'), !miss)
        assert.equal(w.at('loose0')[1] > 1.09, !miss)
        if (two) assert(support(w, 1).includes('loose0'))
        w.advance(150)
        assert(!held(w, 1, 'L'))
      } finally {
        other.free()
      }
    })
})
test('pushing with different footing changes recoil and slip, a partner can resist', () => {
  const values = [push(), push(6), push(6, 0.065), push(0.2, 1, true)].map((s) => {
    const w = start(s)
    w.advance(100)
    const early = w.at('loose0')[2]
    w.advance(110)
    const result = { early, z: w.at('loose0')[2], foot: w.at('p0_Foot_R')[2] }
    w.free()
    return result
  })
  assert(values[0].z > 0.5)
  assert(values[2].foot < values[1].foot - 0.06 && values[2].z < values[1].z - 0.06)
  // After the partner withdraws, the load catches up to the unopposed push.
  assert(values[3].early < values[0].early - 0.04)
  assert(values[3].z >= values[0].z - 0.01)
})
test('a loose pusher, hand and obstruction produce different physical and acoustic openings', () => {
  for (const s of [slide(), slide(true), slide(true, true)])
    check(s, (w) => {
      const jammed = w.fixture.name === 'Jammed leaf'
      const ray = () => occlusion(w, [0.12, 1.5, 0.18], [0.12, 1.5, 0.58])
      assert.equal(ray(), 32)
      let edgeContact = false
      for (let i = 0; i < 200; i++) {
        w.step()
        for (const c of w.contacts) {
          const pair = [c.a, c.b].map((g) => w.names[w.model.geom_bodyid[g]])
          if (
            pair.includes('leaf0') &&
            pair.some((name) =>
              s.fixture.objects!.length === 1 ? name.startsWith('p0_') : name === 'loose0',
            )
          )
            edgeContact = true
        }
      }
      assert(edgeContact)
      assert(Math.abs(w.joint('leaf0') - (jammed ? 0.15 : 0.28)) < 0.005)
      assert.equal(ray(), jammed ? 32 : 0)
      assert.equal(occlusion(w, [0, 1.5, 0.18], [0, 1.5, 0.58]), 0)
    })
})
test('gravity returns the lid after a stop or an intervening object', () => {
  for (const blocked of [false, true])
    check(lid(blocked), (w) => {
      w.advance(110)
      assert(Math.abs(w.joint('lid0') - (blocked ? 0.25 : 0.92)) < 0.02)
      w.advance(108)
      assert(Math.abs(w.joint('lid0')) < 0.01)
    })
})
test('a fast rail and a rising lid reach finite stops with stable rebound at half the step', () => {
  for (const s of [moving(true), lid()]) {
    const door = !!s.fixture.leaves
    const key = door ? 'leaf0' : 'lid0'
    const stop = door ? s.fixture.leaves![0].travel : s.fixture.lids![0].stop
    const results = [8, 16].map((substeps) => {
      const w = start({ ...s, fixture: { ...s.fixture, substeps } })
      try {
        let peak = 0,
          fastest = 0,
          minimum = 0
        for (let k = 0; k < (s.duration || 100); k++) {
          w.step()
          fastest = Math.max(fastest, w.substeps)
          peak = Math.max(peak, w.joint(key))
          minimum = Math.min(minimum, w.joint(key))
        }
        assert(peak >= stop && peak - stop < 0.003 && minimum > -0.001)
        if (door) assert(fastest > substeps)
        return w.joint(key)
      } finally {
        w.free()
      }
    })
    assert(Math.abs(results[0] - results[1]) < 0.002)
  }
})
test('the same commands carry a load through two measured doors, pause, resume and fail on obstruction', () => {
  const first = crossing()
  for (const s of [first, crossing(true), crossing(false, true)])
    check(s, (w) => {
      assert.deepEqual(s.commands, first.commands)
      const west = s.fixture.name === 'West threshold'
      const blocked = s.fixture.name === 'Blocked passage'
      const distance = () => (west ? w.at('loose0')[0] + 2.65 : -10.7 - w.at('loose0')[2])
      w.advance(296)
      const pause = distance()
      w.advance(35)
      assert(Math.abs(pause - distance()) < 0.06)
      assert(held(w, 0, 'R') && pause < 0)
      w.advance(210)
      assert(held(w, 0, 'R'))
      assert.equal(distance() > 0.35, !blocked)
    })
})
