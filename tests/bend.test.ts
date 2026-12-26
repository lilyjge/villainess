import { test } from 'node:test'
import assert from 'node:assert/strict'
import { World } from '../src/world/world.ts'
import { held, onGround } from '../src/world/geometry.ts'
import { torso } from '../src/world/posture.ts'
import {
  contactTick,
  exchangeTicks,
  slideTicks,
  type Setup,
  type Hand,
} from '../src/world/types.ts'

function setup(height = 0, x = -0.18, z = 0.45): Setup {
  const at = { x, y: height, z }
  return {
    floor: { left: -2, right: 2, near: 2, far: -2 },
    people: [{ id: 'me', x: 0, z: 0, yaw: 0, gaze: { yaw: 0, pitch: 1.245 } }],
    tables: height ? [{ x: 0, y: 0, z: z + 0.11, width: 1, depth: 0.35, height }] : [],
    cases: [],
    items: [
      {
        id: 'first',
        label: 'First',
        location: { at },
        kg: 0.1,
        grip: 0.045,
        width: 0.09,
        height: 0.065,
        depth: 0.09,
        color: 0x158667,
      },
    ],
    panels: [],
    planted: true,
    balanced: true,
    interoception: true,
    responsive: true,
    lowReach: true,
  }
}

function reach(hand: Hand = 'right', x = -0.18, z = 0.45, h = 0.065) {
  return { action: 'reach' as const, hand, at: { x, y: h, z } }
}
test('either hand can lower to retrieve and replace different small loads at many heights', () => {
  for (const h of [0, 0.085, 0.25, 0.45, 0.55, 0.68, 0.77])
    for (const z of [0.4, 0.45, 0.5, 0.55, 0.6])
      for (const hand of ['left', 'right'] as const) {
        const sign = hand === 'left' ? 1 : -1
        const room = setup(h, 0.18 * sign, z)
        if (sign > 0)
          Object.assign(room.items[0], {
            id: 'other',
            label: 'Another object',
            kg: 0.46,
            grip: 0.023,
            depth: 0.05,
            width: 0.035,
          })
        const w = new World(room)
        const p = w.body('me')
        assert.ok(
          w.enqueue('me', reach(hand, 0.18 * sign, z, h + 0.065), {
            action: 'place',
            hand,
            at: { x: 0.1 * sign, y: h + 0.00042, z },
          }),
        )
        w.advance(contactTick - 1)
        assert.equal(held(w.state, p, hand), undefined)
        assert.ok(p.bend && torso(p, 1.596).y < 1.59)
        const after = new World(w.save())
        w.step()
        assert.equal(held(w.state, p, hand)?.id, room.items[0].id)
        w.advance(2 * exchangeTicks - contactTick)
        after.advance(2 * exchangeTicks - contactTick + 1)
        assert.deepEqual(after.save(), w.save())
        assert.deepEqual(
          w.events.filter((e) => e.kind === 'transfer').map((e) => e.tick),
          [contactTick, contactTick + exchangeTicks],
        )
        assert.deepEqual(w.state.items[0].location, { at: { x: 0.1 * sign, y: h, z } })
        assert.equal(p.bend, undefined)
        assert.ok(p.work!.legs > 0)
        new World(w.save())
      }
})

test('an interrupted crouch recovers on planted feet before moving and cannot replay contact', () => {
  for (const tick of [1, 38, 65, contactTick - 1, contactTick, contactTick + 3, 128]) {
    const w = new World(setup()),
      p = w.body('me')
    w.enqueue(p.id, reach())
    w.advance(tick)
    const depth = p.bend
    assert.ok(depth)
    w.cancel(p.id)
    assert.equal(p.bend, depth)
    w.enqueue(p.id, { action: 'walk', to: { x: 0, z: -0.7 } })
    w.step()
    const restored = new World(w.save())
    for (let i = 0; i < 215; i++) {
      if (p.bend) {
        assert.deepEqual([p.x, p.z, p.yaw], [0, 0, 0])
        assert.ok(p.bend < depth)
      }
      w.step()
      restored.step()
    }
    assert.deepEqual(restored.save(), w.save())
    assert.ok(p.z < -0.68 && !p.bend)
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, tick >= contactTick ? 1 : 0)
  }
})
test('a low request can still be blocked, too far, too heavy, or lack a supporting floor', () => {
  for (const problem of ['weight', 'arm', 'wall', 'range', 'base']) {
    const q = setup()
    if (problem === 'weight') q.items[0].kg = 4
    if (problem === 'arm') q.people[0].reach = 0.23
    if (problem === 'wall')
      q.panels.push({ x: 0, z: 0.369, y: 0, width: 1, height: 2, depth: 0.035, loss: 7 })
    if (problem === 'range') q.items[0].location = { at: { x: -0.18, z: 1.66, y: 0 } }
    if (problem === 'base') {
      assert.throws(() => new World({ ...q, lowReach: false }))
      assert.throws(() => new World(setup(0, -0.18, 1.99)))
      assert.throws(() => new World(setup(0, -0.18, 0.1)))
      continue
    }
    const w = new World(q)
    w.enqueue('me', reach('right', -0.18, problem === 'range' ? 1.66 : 0.45))
    w.advance(170)
    assert.equal(
      w.events.some((e) => e.kind === 'transfer'),
      false,
    )
    assert.equal(w.body('me').bend, undefined)
    assert.equal(
      w.events.find((e) => e.kind === 'fail')?.why,
      problem === 'weight' ? 'grip' : problem === 'wall' ? 'blocked motion' : 'out of reach',
    )
  }
})

test('a low sliding stroke respects weight above, feet and bounded ground support', () => {
  const q = setup()
  q.items[0].bearingKg = 0.4
  q.items.push({
    ...q.items[0],
    id: 'top',
    width: 0.025,
    depth: 0.04,
    location: { at: { x: -0.18, y: 0.065, z: 0.45 } },
  })
  const w = new World(q)
  w.enqueue('me', {
    action: 'slide',
    hand: 'right',
    at: { x: -0.18, y: 0.035, z: 0.405 },
    delta: { x: 0.12, z: 0 },
  })
  w.advance(contactTick + slideTicks)
  assert.equal(w.events.filter((e) => e.kind === 'shift').length, 2 * slideTicks)
  for (const item of w.state.items)
    assert.ok('at' in item.location && Math.abs(item.location.at.x + 0.06) < 1e-6)
  assert.ok(w.body('me').bend)
  assert.equal(
    onGround(w.state, { x: 0, y: 0, z: 1.99, width: 0.1, height: 0.1, depth: 0.1 }),
    false,
  )
  w.advance(70)
  assert.ok(!w.body('me').bend)
  const slide = {
    action: 'slide' as const,
    hand: 'right' as const,
    at: { x: -0.06, y: 0.035, z: 0.405 },
    delta: { x: 0, z: -0.25 },
  }
  w.enqueue('me', slide)
  w.advance(180)
  assert.equal(w.events.find((e) => e.kind === 'fail')?.why, 'obstruction')
  new World(w.save())
})

test('a person cannot walk through a floor load and a corrupted lowered pose fails restoration', () => {
  const w = new World(setup())
  w.enqueue('me', { action: 'walk', to: { x: 0, z: 0.8 } })
  w.advance(130)
  assert.ok(w.body('me').z < 0.22)
  assert.ok(w.events.some((e) => e.kind === 'fail' && e.why === 'blocked path'))
  const other = new World(setup())
  other.enqueue('me', reach())
  other.advance(33)
  const save = other.save()
  save.state.people[0].bend = 0.2
  assert.throws(() => new World(save), /low reach/)
})

test('a standing lean moves a measured shoulder and eyes, with no bonus to arm length', () => {
  for (const hand of ['left', 'right'] as const) {
    const x = hand === 'left' ? 0.09 : -0.09
    for (const [height, z] of [
      [1, 0.65],
      [1.11, 0.7],
    ]) {
      for (const mode of ['on', 'off', 'short', 'heavy', 'away', 'wall']) {
        const q = setup(height, x, z)
        q.leanReach = mode !== 'off'
        if (mode === 'short') q.people[0].reach = 0.28
        if (mode === 'heavy') q.items[0].kg = 4
        if (mode === 'wall')
          q.panels.push({ x: 0, z: 0.361, y: 0, height: 2, depth: 0.02, width: 2, loss: 7 })
        const w = new World(q),
          p = w.body('me')
        w.enqueue('me', reach(hand, x, mode === 'away' ? 0.89 : z, height + 0.065))
        w.advance(contactTick - 1)
        if (mode === 'on') {
          assert.ok(p.active?.incline && p.bend && p.bend < 0.1)
          assert.ok(torso(p, 1.37).z > 0.09 && torso(p, 1.52).z > 0.14)
          assert.equal(held(w.state, p, hand), undefined)
          assert.deepEqual(new World(w.save()).save(), w.save())
          const cut = w.save()
          cut.state.people[0].active!.bend = 0.5
          assert.throws(() => new World(cut))
        }
        w.advance(exchangeTicks)
        assert.deepEqual([p.x, p.z, p.yaw], [0, 0, 0])
        assert.equal(p.bend, undefined)
        assert.equal(!!held(w.state, p, hand), mode === 'on', mode)
        assert.equal(
          w.events.find((e) => e.kind === 'fail')?.why,
          mode === 'on'
            ? undefined
            : mode === 'wall'
              ? 'blocked motion'
              : mode === 'heavy'
                ? 'grip'
                : 'out of reach',
        )
      }
    }
  }
})

test('interrupting a standing reach recovers before the next walk and preserves committed effects', () => {
  for (const tick of [15, contactTick - 1, contactTick, contactTick + 2, 130]) {
    const w = new World({ ...setup(1, -0.08, 0.65), leanReach: true }),
      p = w.body('me')
    w.enqueue('me', reach('right', -0.08, 0.65, 1.065))
    w.advance(tick)
    const at = torso(p, 1.596)
    w.cancel('me')
    assert.deepEqual(torso(p, 1.596), at)
    w.enqueue('me', { action: 'walk', to: { x: 0, z: -0.6 } })
    w.step()
    const replay = new World(w.save())
    let z = at.z
    for (let i = 0; i < 175; i++) {
      if (p.bend) {
        assert.equal(p.z, 0)
        assert.ok(torso(p, 1.596).z < z)
        z = torso(p, 1.596).z
      }
      w.step()
    }
    replay.advance(175)
    assert.deepEqual(replay.save(), w.save())
    assert.ok(p.z < -0.58 && !p.bend)
    assert.equal(w.events.filter((e) => e.kind === 'transfer').length, tick >= contactTick ? 1 : 0)
  }
})
