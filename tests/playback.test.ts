import assert from 'node:assert/strict'
import { test } from 'node:test'
import { trayPass, lift, balance } from '../src/content/physical.ts'
import { comparison, modes } from '../src/content/balance.ts'
import { Playback, open, type Vision } from '../src/lab/playback.ts'
import { practice, moving } from '../src/content/practice.ts'
import { baseRate, hz } from '../src/physical/schema.ts'
const eyes: Vision = {
  arrange() {},
  clear() {},
  capture: (w, i) => ({ width: 2, height: 2, png: i + '_' + w.tick }),
  depth: {
    at() {
      return { x: -0.17, y: 1.063, z: 0.39 }
    },
  },
}
test('seek replays edits and cancellations, including the previous private exposure and pending images', () => {
  const p = new Playback(trayPass(), {}, eyes)
  try {
    assert(p.send(0, { kind: 'gaze', pitch: 0.67, yaw: 0, duration: 190, fade: 15 }, 12))
    const id = p.w.commands.length - 1
    p.advance(120)
    assert(p.cancel(id))
    p.advance(63)
    assert(
      p.send(1, {
        kind: 'joint',
        joint: 'curl_L',
        value: 0.25,
        mode: 'position',
        duration: 60,
        cap: 1.4,
      }),
    )
    p.advance(18)
    const save = p.archive()
    p.advance(65)
    const after = p.archive()
    for (const tick of [201, 6, 0, 120, 183, 201]) {
      p.seek(tick)
      assert.equal(p.w.tick, tick)
      for (const i of [0, 1]) {
        const pic = p.senses.read(i).image
        if (tick >= 6) assert(pic && tick - pic.tick >= 2 && tick - pic.tick < 12)
        else assert.equal(pic, undefined)
      }
      if (tick === 201) assert.deepEqual(p.archive(), save)
    }
    const q = open(JSON.parse(JSON.stringify(save)), eyes)
    try {
      q.advance(65)
      assert.deepEqual(q.archive(), after)
    } finally {
      q.free()
    }
    p.seek(112)
    p.send(0, { kind: 'grip', strength: 0, side: 'R', duration: 200 })
    assert.equal(p.edits.length, 2)
    p.seek(266)
    assert.notDeepEqual(p.w.save().state, after.current.state)
    assert.equal(p.w.commands[id].cancelled, undefined)
  } finally {
    p.free()
  }
})
test('a pixel records the operator choice and the resolved motor command, without refreshing it on replay', () => {
  const p = new Playback(lift(), { mass: 0.31, rate: 480 }, eyes)
  try {
    p.advance(12)
    assert(
      p.send(
        0,
        { kind: 'pixel', side: 'R', frame: 10, uv: [0.5, 0.5], offset: [0, 0.06, 0], duration: 30 },
        8,
      ),
    )
    p.advance(24)
    const s = p.archive()
    const q = open(JSON.parse(JSON.stringify(s)), {
      ...eyes,
      depth: {
        at() {
          throw Error('unexpected re-target')
        },
      },
    })
    try {
      assert.deepEqual(q.archive(), s)
    } finally {
      q.free()
    }
    s.current.state[0] += 0.1
    assert.throws(() => open(s), /diverged/)
    assert.throws(() => open({ ...s, engine: 'wrong' }), /engine/)
    assert.throws(() => open({ ...s, settings: { mass: Infinity } }), /setting/)
  } finally {
    p.free()
  }
})
test('saved rates survive a change of default and implicit 480 Hz lab recordings still open', () => {
  for (const rate of [undefined, 480, 1440, 1920]) {
    const p = new Playback(lift(), { rate })
    try {
      p.advance(12)
      const record = JSON.parse(JSON.stringify(p.archive()))
      assert.equal(record.settings.rate, rate ?? baseRate)
      if (rate === 480) {
        delete record.settings.rate
        delete record.initial.fixture.substeps
        delete record.current.fixture.substeps
      }
      const q = open(record)
      try {
        assert.equal(q.w.spec.substeps * hz, rate ?? baseRate)
        assert.deepEqual(q.w.save(), p.w.save())
      } finally {
        q.free()
      }
    } finally {
      p.free()
    }
  }
})
test('the mixed balance study and an all-joint restart retain their modes on disk and seek', () => {
  const study = comparison()
  for (const settings of [{}, { balance: 'joints' as const }]) {
    const p = new Playback(study, settings, eyes)
    try {
      assert.deepEqual(
        p.w.fixture.people.map((b) => b.balance),
        settings.balance ? modes.map(() => 'joints') : modes,
      )
      assert.deepEqual(p.w.commands, study.commands)
      p.advance(79)
      assert(p.send(2, { kind: 'off', system: 'balance', duration: 36 }))
      p.advance(4)
      assert.equal(p.w.drive(2).balance, false)
      assert(p.cancel(p.w.commands.length - 1))
      assert.equal(p.w.drive(2).balance, true)
      p.advance(16)
      const file = JSON.parse(JSON.stringify(p.archive()))
      assert.throws(() => open({ ...file, settings: { balance: 'unknown' } }), /balance mode/)
      const replay = open(file, eyes)
      try {
        replay.seek(81)
        assert.equal(replay.w.drive(2).balance, false)
        replay.seek(99)
        assert.deepEqual(replay.w.save(), p.w.save())
        assert.deepEqual(replay.senses.read(2), p.senses.read(2))
      } finally {
        replay.free()
      }
    } finally {
      p.free()
    }
  }
  assert.deepEqual(
    study.fixture.people.map((b) => b.balance),
    modes,
  )
})
test('mass scales a whole compound and surface overrides reach all of its pads', () => {
  const baseline = new Playback(trayPass())
  const p = new Playback(trayPass(), { mass: 1.16, material: 0.035 })
  try {
    const id = p.w.body('loose0'),
      first = p.w.model.body_geomadr[id]
    assert(Math.abs(p.w.model.body_mass[id] - 1.16) < 1e-10)
    for (let i = 0; i < 3; i++) {
      const k = 3 * id + i
      assert(Math.abs(p.w.model.body_ipos[k] - baseline.w.model.body_ipos[k]) < 1e-9)
      assert(Math.abs(p.w.model.body_inertia[k] - 2 * baseline.w.model.body_inertia[k]) < 1e-9)
    }
    for (let i = 0; i < 5; i++) assert.equal(p.w.model.geom_friction[3 * (first + i)], 0.035)
    assert.equal(p.w.model.body_mass[p.w.body('loose1')], 0.15)
  } finally {
    p.free()
    baseline.free()
  }
})

test('older recordings keep speed-only subdivision on both sides of the saved tick', () => {
  const before = new Playback(moving(), { stepRule: 'speed', noSlip: false })
  const after = new Playback(moving())
  try {
    before.advance(48)
    const file = JSON.parse(JSON.stringify(before.archive()))
    delete file.settings.stepRule
    delete file.settings.noSlip
    delete file.initial.fixture.stepRule
    delete file.initial.fixture.noSlip
    delete file.current.fixture.stepRule
    delete file.current.fixture.noSlip
    const copy = open(file)
    try {
      assert.equal(copy.settings.stepRule, 'speed')
      assert.equal(copy.w.spec.noSlip, false)
      assert.deepEqual(copy.w.save(), before.w.save())
      copy.advance(36)
      before.advance(36)
      after.advance(84)
      assert.deepEqual(copy.w.save(), before.w.save())
      assert.notDeepEqual(after.w.save().state, before.w.save().state)
      assert.throws(() => open({ ...file, settings: { stepRule: 'other' } }), /step rule/)
    } finally {
      copy.free()
    }
  } finally {
    before.free()
    after.free()
  }
})

test('external pushes, duration and cancellations replay without another camera pick', () => {
  const p = new Playback(lift())
  try {
    p.advance(16)
    const pressure = {
      body: 'loose0',
      point: [0, 0.03, 0.015] as [number, number, number],
      force: [5, 0, 0] as [number, number, number],
      duration: 9,
    }
    const before = p.w.save()
    assert(!p.push({ ...pressure, body: 'world' }))
    assert(!p.push({ ...pressure, force: [Infinity, 0, 0] }))
    assert(!p.push({ ...pressure, point: [1e9, 0, 0] }))
    assert(p.push(pressure))
    assert.deepEqual(p.w.save().state, before.state)
    p.advance(4)
    const moving = p.w.at('loose0')
    assert(moving[0] > -0.155)
    assert(p.cancelPush(0))
    assert(!p.cancelPush(0))
    p.advance(10)
    const after = p.archive()
    p.seek(15)
    assert.equal(p.w.loads.length, 0)
    p.seek(19)
    assert.equal(p.w.loads[0].cancelled, undefined)
    const replay = open(JSON.parse(JSON.stringify(p.archive())))
    try {
      replay.seek(30)
      assert.deepEqual(replay.archive(), after)
      assert.equal(replay.w.loads[0].cancelled, 20)
      replay.seek(10)
      assert(replay.send(0, { kind: 'off', system: 'motors', duration: 10 }))
      replay.seek(30)
      assert.equal(replay.w.loads.length, 0)
    } finally {
      replay.free()
    }
  } finally {
    p.free()
  }
})
test('late spectator forces extend the playable recording through reopen and rewind', () => {
  const p = new Playback(lift())
  try {
    p.seek(p.duration - 1)
    const last = p.w.tick
    assert(p.push({ body: 'loose0', point: [0, 0.043, 0], force: [2, 0, 0], duration: 5 }))
    const replay = open(JSON.parse(JSON.stringify(p.archive())))
    try {
      assert.equal(replay.duration, last + 5 + 2 * hz)
      replay.seek(0)
      assert.equal(replay.duration, p.duration)
      assert(replay.send(0, { kind: 'off', system: 'balance', duration: 5 }))
      assert.equal(replay.duration, lift().duration)
    } finally {
      replay.free()
    }
  } finally {
    p.free()
  }
})
test('the gallery supports a round fruit and a separate coil, the screen and load move independently', () => {
  const p = new Playback(practice())
  try {
    p.advance(90)
    assert(Math.abs(p.w.at('loose0')[1] - 1.061) < 0.001)
    assert(Math.abs(p.w.at('loose1')[1] - 1.043) < 0.001)
    p.w.disturb('loose0', [0, 0, 1.1], 6)
    p.advance(35)
    assert(p.w.at('loose0')[2] > 0.045)
    assert(Math.abs(p.w.at('loose1')[2] - 0.73) < 0.001)
  } finally {
    p.free()
  }
  for (const hidden of [true, false]) {
    const r = new Playback(moving(hidden))
    try {
      r.advance(80)
      assert(r.w.at('loose0')[0] > 0.04)
      assert.equal(r.w.joint('leaf0') > 0.56, hidden)
    } finally {
      r.free()
    }
  }
})
test('seeking through recovery does not duplicate the reactive command', () => {
  const p = new Playback(balance())
  try {
    p.advance(180)
    const save = p.w.save()
    assert.equal(save.commands.filter((c) => c.source === 'recovery').length, 1)
    p.seek(65)
    p.seek(180)
    assert.deepEqual(p.w.save(), save)
  } finally {
    p.free()
  }
})
