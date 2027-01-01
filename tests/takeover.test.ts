import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Playback, open, configure } from '../src/lab/playback.ts'
import { sharingStudies } from '../src/content/sharing.ts'
import { targetTrial } from '../src/content/operation.ts'
import { labStudies } from '../src/content/balance.ts'

test('every built-in room can start without timed orders or disturbances', () => {
  for (const s of labStudies) {
    const free = configure(s, { freeStart: true })
    assert.equal(free.duration, 0)
    assert.deepEqual(free.fixture, s.fixture)
    assert.deepEqual([free.commands, free.disturbances], [[], []])
  }
  const study = targetTrial(6, true)
  const p = new Playback(study, { freeStart: true })
  try {
    assert.equal(p.w.commands.length + p.w.loads.length, 0)
    assert.equal(study.disturbances.length, 3)
    assert(
      p.send(0, { kind: 'joint', joint: 'eyeYaw', mode: 'position', value: 0.24, duration: 60 }),
    )
    p.advance(40)
    const archive = p.archive(),
      replay = open(archive)
    try {
      assert.equal(replay.w.commands.length, 1)
      assert(replay.w.joint('p0_eyeYaw') > 0.21)
      assert.deepEqual(replay.w.save(), archive.current)
    } finally {
      replay.free()
    }
  } finally {
    p.free()
  }
  assert.throws(() => configure(study, { freeStart: 1 as unknown as boolean }), /play setting/)
})

test('take over a loaded handoff without changing the other body, live grip or past physics', () => {
  const p = new Playback(sharingStudies[1])
  try {
    p.advance(254)
    const before = p.w.save()
    const current = p.w.active(0)
    assert(current.some((c) => c.kind === 'grip'))
    assert(p.w.commands.some((c) => c.actor === 0 && c.at > 254))
    assert.equal(p.takeOver(8), false)
    assert(p.takeOver(0))
    assert.equal(p.duration, 0)
    assert.deepEqual(p.w.save().state, before.state)
    assert.deepEqual(p.w.active(0), current)
    assert.deepEqual(
      p.w.commands.filter((c) => c.actor === 1),
      before.commands.filter((c) => c.actor === 1),
    )
    assert(
      p.w.commands.filter((c) => c.actor === 0 && c.at > 254).every((c) => c.cancelled === 254),
    )
    assert(p.send(0, { kind: 'grip', side: 'R', strength: 0, duration: 80, fade: 5 }, 4))
    p.advance(70)
    const archive = p.archive(),
      replay = open(archive)
    try {
      assert.deepEqual(replay.w.save(), archive.current)
      replay.seek(253)
      assert(!replay.w.commands.some((c) => c.cancelled === 254))
      replay.advance(71)
      assert.deepEqual(replay.w.save(), archive.current)
    } finally {
      replay.free()
    }
  } finally {
    p.free()
  }
})

test('takeover after a seek discards future edits and preserves independent pushes', () => {
  const p = new Playback(targetTrial(3))
  try {
    p.advance(45)
    assert(p.send(0, { kind: 'grip', side: 'L', strength: 1, duration: 60 }))
    p.advance(70)
    p.seek(30)
    assert(p.takeOver(0))
    assert.equal(p.edits.length, 1)
    assert('takeOver' in p.edits[0])
    p.advance(70)
    assert(!p.w.commands.some((c) => c.kind === 'grip'))
    assert(p.w.at('loose0')[0] > -0.15)
    const a = p.archive()
    a.edits[0] = { tick: 30, takeOver: -1 }
    assert.throws(() => open(a), /Invalid recorded edit/)
  } finally {
    p.free()
  }
})
