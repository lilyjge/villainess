// Integrate the same bodies in Node and WebGL. Compare every tick, the
// visible pose at the two cameras and a backwards read across an impact.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'
import { World } from '../src/world/world.ts'
import { impulse } from '../src/world/rigid.ts'
import { desktop, stone } from '../src/content/reach.ts'

const setup = desktop()
setup.momentum = setup.planted = setup.dynamics = setup.lowReach = true
setup.floor = { left: -3, right: 3, near: 2, far: -2 }
setup.tables = []
setup.people[0].z = 1.2
setup.people[1].z = -1.4
const input = (x, id, shape = {}) => ({
  ...stone,
  id,
  location: { at: { x, y: 1, z: 0 } },
  ...shape,
})
setup.items = [
  input(0.25, 'first'),
  input(setup.people[0].x, 'incoming', {
    location: { at: { x: setup.people[0].x, y: 1.3, z: 0.36 } },
    kg: 0.085,
    restitution: 0.55,
  }),
  input(-0.18, 'second', {
    shape: 'cylinder',
    height: 0.18,
    width: 0.03,
    depth: 0.03,
    color: 0xfec328,
  }),
]
assert(impulse(setup.items[0], { x: -0.18, y: 0, z: 0 }, { x: 0.25, y: 1.04, z: 0.018 }))
assert(impulse(setup.items[1], { x: 0, y: 0, z: 0.3 }))
assert(impulse(setup.items[2], { x: 0.03, y: 0, z: 0 }, { x: -0.18, y: 1.14, z: 0 }))
const node = new World(setup)
const walk = { action: 'walk', to: { x: setup.people[0].x, z: 0.51 } }
node.enqueue(setup.people[0].id, structuredClone(walk))
const frames = []
for (let i = 0; i <= 240; i++) {
  if (i) node.step()
  frames.push(structuredClone(node.state.items))
}
await visualWorker(async (page) => {
  const result = await page.evaluate(
    async ({ setup, frames, walk }) => {
      const { World } = await import('/src/world/world.ts')
      const { Eyes } = await import('/src/perception/eyes.ts')
      const { Viewer } = await import('/src/viewer.ts')
      const { loadModel, v } = await import('/src/motion/rig.ts')
      const { center } = await import('/src/world/orientation.ts')
      const { scene } = await loadModel('/models/consort-day.glb')
      const eyes = new Eyes(scene)
      const canvas = document.createElement('canvas')
      document.body.append(canvas)
      const viewer = new Viewer(canvas, scene)
      const world = new World(setup)
      world.enqueue(setup.people[0].id, walk)
      eyes.arrange(world.state)
      viewer.arrange(world.state)
      let deviation = 0,
        delta = 0,
        poses = 0
      let first, second, prior
      for (let tick = 0; tick < frames.length; tick++) {
        if (tick) world.step()
        const s = world.state
        for (const [i, o] of s.items.entries()) {
          const other = frames[tick][i]
          const values = (item) => [
            ...Object.values(item.location.at),
            ...Object.values(item.rotation || {}),
            ...Object.values(item.momentum.velocity),
            ...Object.values(item.momentum.angular),
          ]
          const expected = values(other)
          values(o).forEach((x, k) => {
            delta = Math.max(delta, Math.abs(x - expected[k]))
          })
        }
        if (tick === 11) prior = world.save()
        if (tick % 4 === 0) {
          for (const stage of [eyes.stage, viewer.stage]) {
            stage.pose(s)
            for (const [i, item] of s.items.entries()) {
              const g = stage.loads[i]
              const mid = g.localToWorld(v(0, item.height / 2, 0))
              deviation = Math.max(deviation, mid.distanceTo(center(item, item.location.at)))
              poses++
            }
          }
        }
        if (tick === 11) first = eyes.read(s, s.people[0], 1).png
        if (tick === 24) second = eyes.read(s, s.people[0], 2).png
      }
      const copy = new World(prior)
      const s = copy.state
      eyes.arrange(s)
      const replay = eyes.read(s, s.people[0], 1).png === first
      copy.advance(world.state.tick - s.tick)
      return {
        poses,
        deviation,
        delta,
        replay,
        changed: first !== second,
        touched: world.events.filter((e) => e.kind === 'touch'),
        events: world.events.filter((e) => e.kind === 'impact').map((e) => e.tick),
        restored: JSON.stringify(copy.save()) === JSON.stringify(world.save()),
      }
    },
    { setup, frames, walk },
  )
  console.log(result)
  assert.ok(result.deviation < 1e-6 && result.delta < 1e-6)
  assert(result.changed && result.replay && result.restored)
  assert(result.touched.some((e) => e.actor === setup.people[0].id && e.touch.site === 'torso'))
  assert.deepEqual(
    result.touched,
    node.events.filter((e) => e.kind === 'touch'),
  )
  assert.deepEqual(
    result.events,
    node.events.filter((e) => e.kind === 'impact').map((e) => e.tick),
  )
})
