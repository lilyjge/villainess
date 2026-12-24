import { test } from 'node:test'
import assert from 'node:assert/strict'
import { desks, interruption, type Delivery } from '../src/content/delivery.ts'
import { Controller, type Decision } from '../src/agent/controller.ts'
import { begin, loadArchive } from '../src/review.ts'
import { Projections } from '../src/perception/projection.ts'
import type { Vision } from '../src/perception/sensors.ts'
import { contactTick } from '../src/world/types.ts'

const recorded: Vision = (_, __, n) => ({
  width: 1,
  height: 1,
  luma: [n],
  png: 'data:image/png;base64,AA==',
})

function rehearsal(
  interrupt: Delivery['interrupt'],
  destination: Delivery['destination'] = 'clear',
  inaudible = false,
) {
  const scene: Delivery = { task: 'delivery', interrupt, destination }
  const trial = desks(scene)
  if (inaudible)
    trial.setup.panels.push({
      x: 0,
      y: 0,
      z: 0.92,
      width: 2,
      depth: 0.02,
      height: 2,
      loss: 42,
    })
  const run = begin(trial, recorded, () => {})
  const depth = new Projections()
  depth.at = (_, __, uv) => ({
    x: uv[0] < 0.5 ? -0.151 : 0.151,
    y: uv[0] < 0.5 ? 1.116 : 1.06,
    z: 0,
  })
  const id = trial.setup.people[0].id
  const actor = new Controller(run, depth, id)
  const instructions = { beforeStep: interruption(scene), pauseOnWords: true }
  actor.sample(10)
  const input = () => actor.input('vision')
  const words = () => input().sensations.filter((s) => s.sense === 'hearing' && s.words)
  assert.equal(words().length, 1)
  const act = (action: Decision['action']) =>
    actor.apply(
      {
        observation: 'Test',
        indication: 'none',
        evidence: ['self'],
        intention: 'Test',
        action,
        speech: null,
      },
      'vision',
      instructions,
    )
  const move = (action: 'reach' | 'place') =>
    act({
      action,
      hand: 'right',
      frame: input().images.at(-1)!.frame,
      uv: [action === 'reach' ? 0.33 : 0.67, 0.55],
    })
  return { run, input, act, words, move }
}

for (const phase of ['grasp', 'release'] as const)
  for (const when of ['before', 'after'] as const)
    test(`a second request ${when} ${phase} interrupts once and preserves the right steps`, () => {
      const { run, input, act, words, move } = rehearsal(`${when}-${phase}`)
      const command = phase === 'grasp' ? 'reach' : 'place'
      if (phase === 'release') assert(move('reach'))
      const start = run.world.state.tick
      assert(move(command))
      assert.equal(words().length, 1)
      const pause = run.world.events.find((e) => e.kind === 'pause')
      assert(pause)
      assert.equal(pause.tick < start + contactTick, when === 'before')
      const held = (phase === 'grasp') === (when === 'after')
      assert.equal(input().self.hands.right, held ? 'light load' : 'empty')
      assert.equal(input().self.paused?.unfinished, when === 'before' ? command : 'idle')
      assert(act({ action: 'bow', lowerEyes: true }))
      assert.equal(words().length, 0)
      assert(act({ action: 'point', hand: 'left' }))
      assert(act({ action: 'resume' }))
      assert.equal(input().self.paused, null)
      if (phase === 'grasp') assert(move('place'))
      assert(!act({ action: 'resume' }))
      const tape = loadArchive(JSON.stringify(run.archive()))
      assert.equal(tape.effects.filter((e) => e.kind === 'voice').length, 2)
      assert.equal(tape.effects.filter((e) => e.kind === 'transfer').length, 2)
      assert.equal(tape.effects.filter((e) => e.kind === 'fail').length, 0)
      assert.deepEqual(run.world.state.items[0].location, { at: { x: 0.151, y: 1.06, z: 0 } })
    })

test('an unheard request does not pause an action or reveal its existence', () => {
  const { input, words, move } = rehearsal('before-grasp', 'clear', true)
  assert(move('reach'))
  assert.equal(input().self.paused, null)
  assert.equal(words().length, 0)
  assert.equal(input().self.last, 'grasp')
})

test('a paused step can be abandoned while the recipient leaves', () => {
  const { run, act, move } = rehearsal('before-grasp', 'gone')
  assert(move('reach'))
  assert(act({ action: 'bow', lowerEyes: false }))
  assert(act({ action: 'discard' }))
  assert(!act({ action: 'resume' }))
  assert(run.world.state.people[1].x > 1.5)
  assert(!run.world.events.some((e) => e.kind === 'transfer'))
})

test('resuming a placement checks the newly occupied space and keeps the load', () => {
  const { run, input, act, move } = rehearsal('before-release', 'blocked')
  assert(move('reach'))
  assert(move('place'))
  assert(act({ action: 'bow', lowerEyes: true }))
  assert(act({ action: 'resume' }))
  assert.equal(input().self.hands.right, 'light load')
  assert(run.world.events.some((e) => e.kind === 'fail' && e.why === 'blocked motion'))
  assert.equal(run.world.events.filter((e) => e.kind === 'transfer').length, 2)
})
