import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { combined } from '../src/content/balance.ts'
import { sit, start } from '../src/content/physical.ts'
import { yaw, type Person } from '../src/physical/schema.ts'
import { PhysicalWorld } from '../src/physical/world.ts'

const actor: Person = { x: 0, z: 0, balance: 'delayed' }
function floor(t: TestContext, p: Partial<Person> = {}) {
  const w = new PhysicalWorld({ name: 'Floor', people: [{ ...actor, ...p }] })
  t.after(() => w.free())
  return w
}

test('proprioception is quantized and arrives only after the chosen delay', (t) => {
  const live = floor(t, { senseDelay: 0 })
  const lag = floor(t, { senseDelay: 3 })
  for (const w of [live, lag]) {
    w.request(0, { kind: 'off', system: 'balance', duration: 25 })
    w.disturb('p0_Chest', [70, 0, 85], 6, 8)
  }
  const readings = []
  for (let tick = 0; tick < 20; tick++) {
    live.step()
    lag.step()
    const observed = live.balanceReading(0)!
    assert.equal(observed.tick, tick)
    for (const value of [...observed.anchors.flat(), ...observed.axes.flat(), ...observed.up])
      assert.equal(value, Math.round(value * 1000) / 1000)
    for (const value of [...observed.rates.flat(), ...observed.speed, ...observed.spin])
      assert.equal(value, Math.round(value * 100) / 100)
    readings.push(observed)
    assert.deepEqual(lag.balanceReading(0), readings[tick - 3])
  }
  assert.equal(readings[8].support, 3)
  assert(readings[9].speed[2] > readings[8].speed[2])
  lag.balanceReading(0)!.speed[0] = 999
  assert.notEqual(lag.balanceReading(0)!.speed[0], 999)
})

test('changing a remote prop and a later command leaves delivered body feedback unchanged', (t) => {
  const worlds = [0.1, 4].map((kg) => {
    const w = new PhysicalWorld({
      name: 'Room ' + kg,
      people: [actor],
      objects: [{ at: [2, 0.08, 1.5], size: [0.15, 0.16, 0.17], kg }],
      refine: false,
    })
    t.after(() => w.free())
    w.request(0, { kind: 'step', left: 0, forward: 0.18, turn: 0.2, duration: 80 })
    w.request(
      0,
      { kind: 'reach', side: kg > 1 ? 'R' : 'L', wrist: [0, 1.2, 0.3], duration: 50 },
      64,
    )
    return w
  })
  for (let i = 0; i < 64; i++) {
    for (const w of worlds) w.step()
    assert.deepEqual(worlds[0].balanceReading(0), worlds[1].balanceReading(0))
    assert.deepEqual(worlds[0].data.ctrl, worlds[1].data.ctrl)
  }
})

test('delayed recovery is motor only and replays its pending samples once', (t) => {
  const w = floor(t)
  w.disturb('p0_Chest', [0, 0, 230], 6, 30)
  w.advance(35)
  const tape = JSON.parse(JSON.stringify(w.save()))
  assert.deepEqual(
    tape.feedback[0].map((f: { tick: number }) => f.tick),
    [33, 34],
  )
  const replay = new PhysicalWorld(tape.fixture, tape)
  t.after(() => replay.free())
  for (let i = 0; i < 200; i++) {
    w.step()
    assert(w.data.qfrc_applied.every((v: number) => v === 0))
    for (const a of w.rigs[0].axes) assert(Math.abs(w.data.ctrl[a.u]) <= a.effort)
  }
  replay.advance(200)
  assert.deepEqual(replay.save(), w.save())
  assert.equal(w.commands.length, 1)
  assert.equal(w.commands[0].source, 'recovery')
  assert(w.at('p0_Hips')[1] > 0.94)
  tape.feedback[0].pop()
  assert.throws(() => new PhysicalWorld(tape.fixture, tape), /balance history/)
  for (const senseDelay of [-1, 1.2, 13])
    assert.throws(() => floor(t, { senseDelay }), /balance delay/)
  assert(!('feedback' in floor(t, { balance: 'joints' }).save()))
})

test('the rise controller yields to manual axes, balance off and all motors off', (t) => {
  const w = floor(t)
  const off = floor(t, { balance: 'off' })
  const rise = { kind: 'sit', amount: 0, fade: 80, duration: 100 } as const
  w.request(0, rise)
  off.request(0, rise)
  assert.notEqual(w.drive(0, 25).goals.hip_L.value, off.drive(0, 25).goals.hip_L.value)
  const suspended = w.commands.length
  w.request(0, { kind: 'off', system: 'balance', duration: 40 })
  assert.deepEqual(w.drive(0, 25).goals, off.drive(0, 25).goals)
  w.cancel(suspended)
  for (const joint of ['hip_L', 'knee_R', 'ankleRoll_L', 'bend']) {
    w.request(0, {
      kind: 'joint',
      joint,
      value: 0.17,
      mode: 'position',
      cap: 0.02,
      duration: 50,
      source: 'sit',
    })
    assert.equal(w.drive(0, 25).goals[joint].value, 0.17)
  }
  w.advance(4)
  for (const a of w.rigs[0].axes)
    if (w.drive(0).goals[a.name].manual) assert(Math.abs(w.data.ctrl[a.u]) <= 0.02)
  w.request(0, { kind: 'off', system: 'motors', duration: 5 })
  w.step()
  assert(w.data.ctrl.every((v: number) => v === 0))
})

test('one tick of lag permits a reach and turn at two rates, but a long delay can cause a fall', (t) => {
  for (const [substeps, senseDelay] of [
    [12, 1],
    [24, 1],
    [12, 12],
  ]) {
    const s = combined()
    const p = s.fixture.people[0]
    p.balance = 'delayed'
    p.senseDelay = senseDelay
    s.fixture.substeps = substeps
    const w = start(s)
    t.after(() => w.free())
    w.advance(s.duration)
    const [left, height, forward] = yaw(w.at('p0_Hips'), -p.yaw!)
    if (senseDelay === 12) {
      assert(height < 0.35)
      continue
    }
    const [x, y, z, q] = w.orientation('p0_Hips')
    const heading = Math.atan2(2 * (x * z + q * y), 1 - 2 * (x * x + y * y))
    assert(height > 0.85 && Math.abs(forward - 0.33) < 0.05 && Math.abs(left + 0.07) < 0.03)
    assert(Math.abs(heading - p.yaw! - 0.21) < 0.05)
  }
})

test('the active rise command transfers weight and stands from two bench heights', (t) => {
  for (const height of [0.42, 0.46]) {
    const s = sit()
    const seat = s.fixture.objects![0]
    seat.size[1] = height
    seat.at[1] = height / 2
    s.fixture.people[0].balance = 'delayed'
    const w = start(s)
    t.after(() => w.free())
    w.advance(165)
    assert(w.balanceReading(0)!.support & 4)
    assert(Math.abs(w.at('p0_Hips')[1] - height - 0.088) < 0.02)
    w.advance(195)
    assert(w.at('p0_Hips')[1] > 0.95)
    assert.equal(w.balanceReading(0)!.support, 3)
  }
})
