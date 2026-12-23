import { test } from 'node:test'
import assert from 'node:assert/strict'
import { begin, loadArchive } from '../src/review.ts'
import { Controller, type Decision } from '../src/agent/controller.ts'
import { desktop } from '../src/content/reach.ts'
import { Projections } from '../src/perception/projection.ts'
import type { Vision } from '../src/perception/sensors.ts'
import { contactTick } from '../src/world/types.ts'

const sample: Vision = (_, __, n) => ({
  width: 1,
  height: 1,
  luma: [n],
  png: 'data:image/png;base64,AA==',
})

function fixture() {
  const run = begin({ title: 'Fixture', setup: desktop() }, sample, () => {})
  const depth = new Projections()
  depth.at = (_, __, uv) => (uv[0] < 0.4 ? { x: -0.13, y: 1.06, z: 0 } : { x: 0, y: 1.065, z: 0 })
  const actor = new Controller(run, depth, 'reader')
  actor.sample(0)
  return { run, actor }
}

function choose(action: Decision['action']): Decision {
  return {
    observation: 'A surface.',
    indication: 'none',
    intention: 'Try.',
    evidence: ['self'],
    action,
    speech: null,
  }
}
const grab = choose({ action: 'reach', hand: 'right', frame: 1, uv: [0.5, 0.5] })

test('the clock pauses for decisions and unsupported attempts do not undo a grasp', async () => {
  const { run, actor } = fixture()
  const packet = actor.input('vision')
  await new Promise((resolve) => setTimeout(resolve, 5))
  assert.equal(run.world.state.tick, 0)
  assert.deepEqual(actor.input('vision'), packet)
  assert(actor.apply(grab, 'vision'))
  const held = actor.input('vision')
  assert.equal(held.self.hands.right, 'light load')
  assert.equal(held.self.last, 'grasp')
  assert.deepEqual(
    held.images.map((i) => i.tick),
    [0, 140],
  )
  assert.deepEqual(held.images[0], packet.images[0])
  assert(held.sensations.some((s) => s.sense === 'touch' && s.tick === contactTick))
  assert(actor.apply(choose({ action: 'try', capability: 'embroider' }), 'vision'))
  assert.equal(actor.input('vision').self.hands.right, 'light load')
  assert(!JSON.stringify(actor.input('vision')).includes('embroider'))
  const archive = loadArchive(JSON.stringify(run.archive()))
  assert.equal(archive.effects.filter((e) => e.kind === 'gap').length, 1)
  assert.equal(archive.effects.filter((e) => e.kind === 'transfer').length, 1)
  assert(
    actor.apply(
      choose({
        action: 'place',
        hand: 'right',
        frame: actor.input('vision').images[0].frame,
        uv: [0.3, 0.6],
      }),
      'vision',
    ),
  )
  assert.equal(actor.input('vision').self.last, 'release')
  assert.equal(run.world.events.filter((e) => e.kind === 'transfer').length, 2)
})

test('only delivered frames can guide an action, even if depth was recorded', () => {
  const { run, actor } = fixture()
  assert.deepEqual(actor.input('facts').images, [])
  assert.deepEqual(actor.input('facts').targets, [])
  assert(!actor.apply(grab, 'facts'))
  assert(!actor.apply(grab, 'vision'))
  assert.equal(run.world.events.length, 0)
  assert.throws(() => actor.sample(23), /camera sample/)
})

test('speech and relative action execute through the body with no recognizer deciding for her', () => {
  const { run, actor } = fixture()
  run.world.say('neighbour', { text: 'Hello.', volume: 'normal' })
  actor.sample(20)
  actor.sample(50)
  const observation = actor.input('vision')
  assert.deepEqual(
    observation.images.map((im) => im.tick),
    [0, 20, 50],
  )
  assert.equal(observation.sensations.filter((s) => s.sense === 'hearing').length, 1)
  assert(
    actor.apply(
      {
        ...choose({ action: 'turn', degrees: 180 }),
        speech: { text: 'Morning.', volume: 'normal' },
      },
      'vision',
    ),
  )
  assert(Math.abs(run.world.body('reader').yaw) < 0.02)
  assert.equal(run.world.events.filter((e) => e.kind === 'voice' && e.actor === 'reader').length, 1)
  assert.equal(actor.input('vision').images.length, 1)
})
