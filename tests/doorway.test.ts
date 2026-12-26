import assert from 'node:assert/strict'
import { test } from 'node:test'
import { doorway, furnishDoors, type NamedDoorway } from '../src/content/doorway.ts'
import { populate, type Setting } from '../src/content/setting.ts'
import { cast, court, doorPlaces, palacePlaces } from '../src/day/room.ts'
import { World } from '../src/world/world.ts'
import { hear } from '../src/world/acoustics.ts'
import { blocksStep, railAxis } from '../src/world/geometry.ts'
import { contactTick } from '../src/world/types.ts'
import { distance } from '../src/core/plan.ts'

const spec: NamedDoorway = {
  x: 8,
  z: -7,
  name: 'Study',
  span: 5.5,
  opening: 1.6,
  facing: 'south',
  height: 2.85,
  loss: 30,
  closed: true,
}
const bare: Setting = {
  title: 'Door exercise',
  places: {},
  room: {
    floor: { left: 4, right: 12, near: -3, far: -11 },
    panels: [],
    cases: [],
    items: [],
    tables: [],
    followHand: true,
  },
  stations: [{ id: 'a', x: 6, z: -5, yaw: 0 }],
  doorways: [spec],
}
test('a pair of sliding leaves shares one geometry for either hand, four facings, feet, ears and gaze', () => {
  for (const [i, facing] of (['south', 'east', 'north', 'west'] as const).entries())
    for (const sign of [-1, 1]) {
      const yaw = (i * Math.PI) / 2,
        c = Math.round(Math.cos(yaw)),
        d = Math.round(Math.sin(yaw))
      const pt = (u: number, v: number) => ({
        x: spec.x + u * c + v * d,
        z: spec.z - u * d + v * c,
      })
      const side = sign > 0 ? 'right' : 'left'
      const startAt = 'Study · ' + side + ' screen'
      const setting = { ...bare, doorways: [{ ...spec, facing }] }
      const r = populate(setting, [{ ...cast[0], startAt, knownPlaces: [startAt] }])
      assert.deepEqual(r.profiles!.get('a')!.context.places, [startAt])
      const w = new World(r.setup),
        p = w.body('a')
      const through = pt(sign * 0.39, -1.1)
      const check = (open: boolean) => {
        assert.equal(blocksStep(w.state, p, through), !open)
        const sound = hear(w.state, p, {
          tick: w.state.tick,
          actor: 'someone',
          kind: 'voice',
          at: { ...through, y: 1.5 },
          voice: { volume: 'normal', text: 'Pardon me' },
        })
        assert.equal(sound?.words, open ? 'Pardon me' : undefined)
      }
      check(false)
      for (const action of ['open', 'close'] as const) {
        const cmd = {
          action,
          hand: side,
          at: { ...pt(sign * (action === 'open' ? 0.08 : 0.88), 0.076), y: 1.232 },
        }
        w.enqueue(p.id, cmd)
        w.aimHand(p.id, cmd)
        w.advance(contactTick + 31)
        assert.deepEqual(p.fixation?.target, p.active?.contactAt)
        assert.ok(p.fixation?.hand)
        const saved = new World(w.save())
        w.advance(140)
        saved.advance(140)
        assert.deepEqual(saved.save(), w.save())
        check(action === 'open')
      }
      assert.deepEqual(
        w.events.filter((e) => e.kind === 'fail'),
        [],
      )
      assert.equal(w.events.filter((e) => e.kind === 'panel').length, 120)
      assert.equal(w.events.filter((e) => e.kind === 'door').length, 2)
    }
  assert.equal(bare.room.panels.length, 0)
  assert.deepEqual(bare.places, {})
})
test('looking away releases the hand fixation and a subsequent obstruction preserves the actual opening', () => {
  const layout = populate({ ...bare, doorways: [{ ...spec, closed: false }] }, [
    { ...cast[0], startAt: 'Study · right screen' },
  ]).setup
  const w = new World({
    ...layout,
    people: [...layout.people, { x: 7.98, z: -7.14, id: 'b', yaw: 0 }],
  })
  const p = w.body('a'),
    panel = w.state.panels.at(-1)!
  const cmd = { action: 'close', hand: 'right', at: { x: 8.88, y: 1.232, z: -6.924 } } as const
  w.enqueue(p.id, cmd)
  w.aimHand(p.id, cmd)
  w.advance(contactTick + 10)
  assert.deepEqual(p.fixation?.target, p.active?.contactAt)
  const gaze = { yaw: 0.19, pitch: -0.08 }
  assert.ok(w.fixate(p.id, gaze, 180))
  w.advance(110)
  assert.deepEqual(p.fixation?.target, gaze)
  const axis = railAxis(panel)
  assert.ok(panel[axis] > panel.rail!.closed && panel[axis] < panel.rail!.opened)
  assert.ok(w.events.some((e) => e.kind === 'fail' && e.why === 'obstruction'))
  assert.equal(
    w.events.some((e) => e.kind === 'door'),
    false,
  )
})
test('a doorway description expands once and rejects invalid dimensions, names and collision shapes', () => {
  const expanded = furnishDoors(bare)
  assert.equal(furnishDoors(expanded), expanded)
  assert.equal(expanded.room.panels.length, 6)
  assert.equal(Object.keys(expanded.places).length, 2)
  assert.throws(() => furnishDoors({ ...bare, doorways: [spec, spec] }))
  assert.throws(() => furnishDoors({ ...bare, doorways: [{ ...spec, name: '' }] }))
  for (const patch of [
    { height: 1 },
    { opening: 0.61 },
    { span: 3 },
    { facing: 'up' },
    { closed: 3 },
    { loss: -1 },
    { x: NaN },
  ])
    assert.throws(() => doorway({ ...spec, ...patch } as NamedDoorway))
  const trial = populate(bare, [cast[0]])
  for (const pull of [0, 1, NaN]) {
    const room = structuredClone(trial.setup)
    room.panels.at(-1)!.rail!.pull = pull
    assert.throws(() => new World(room))
  }
  assert.throws(() => new World({ ...trial.setup, followHand: 'yes' as unknown as boolean }))
})
test('the palace still has walkable outer and inner routes with all leaves at their open stops', () => {
  const trial = court([cast[0]], true, true, true, true, true)
  assert.equal(trial.setup.westRooms, 'screens')
  for (const room of ['Chamber', 'Reception room'])
    for (const [name, mark] of Object.entries({ ...palacePlaces, ...doorPlaces })) {
      if (room === name) continue
      const w = new World({ ...trial.setup, people: [{ ...mark, id: 'p' }] })
      w.enqueue('p', { action: 'walk', to: palacePlaces[room] })
      w.advance(2200)
      assert.ok(distance(w.body('p'), palacePlaces[room]) < 0.001, name + ' → ' + room)
    }
})
