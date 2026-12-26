// Run both selectors on the same first-person samples. The harness
// supplies the world, but neither selector sees its other inhabitants.
import { visualWorker } from '../scripts/visual-worker.mjs'
import { mkdir, writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const seconds = Number(process.argv[2] ?? 30)
await visualWorker(async (page) => {
  const trials = await page.evaluate(async (seconds) => {
    const { World } = await import('/src/world/world.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const { cast } = await import('/src/day/room.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { Sensors } = await import('/src/perception/sensors.ts')
    const { Watch } = await import('/src/perception/watch.ts')
    const { loadModel } = await import('/src/motion/rig.ts')
    const eyes = new Eyes((await loadModel('/models/consort-day.glb')).scene)
    eyes.encoding = 'rgb'
    const trials = []
    function both(name, world, step, duration) {
      const s = world.state,
        p = s.people[0]
      const sensor = new Sensors(eyes.read)
      eyes.arrange(s)
      eyes.projections.visibleClearance = true
      const atStart = sensor.sample(s, p, [])
      const opening = atStart.find((e) => e.sense === 'sight')
      const body = atStart.find((e) => e.sense === 'body')
      const sample = [],
        old = [],
        next = []
      let current
      const compare = (a, b, near) => {
        current = eyes.projections.change(p.id, a, b, near, false, true)
        return current
      }
      const baseline = new Watch(body, opening, (a, b, near) =>
        eyes.projections.change(p.id, a, b, near),
      )
      const revised = new Watch(body, opening, compare)
      const save = (a, records) => {
        if (!a) return
        const causes = a.triggers.filter((t) => t !== 'periodic')
        if (causes.length) records.push([a.tick, a.self.activity, causes])
      }
      for (let i = 0; i < duration; i++) {
        const n = world.events.length
        step(i)
        const observations = sensor.sample(s, p, world.events.slice(n))
        const sight = observations.find((e) => e.sense === 'sight')
        current = undefined
        save(baseline.update({ observations }), old)
        save(revised.update({ observations }), next)
        if (current && sight) {
          sample.push([
            s.tick,
            p.active?.command.action ?? 'idle',
            sight.moving,
            ...['edge', 'revealed', 'cluster', 'foreground', 'unexpected', 'lost'].map((k) =>
              Math.round(1960 * (current[k] ?? 0)),
            ),
          ])
        }
      }
      trials.push({ name, old, next, sample })
    }
    for (const k of [0, 1, 2, 4]) {
      const person = cast[k]
      const run = new Rounds([{ ...person, delivery: undefined }], 109 + k)
      both('solo' + k, run.world, () => run.step(), seconds * 60)
    }
    for (const hidden of [false, true])
      for (const side of [-1, 1]) {
        for (const action of ['walk', 'turn', 'steady']) {
          const w = new World({
            floor: { left: -8, right: 8, near: 9, far: -8 },
            responsive: true,
            planted: true,
            balanced: true,
            people: [
              {
                id: 'viewer',
                x: 0,
                z: -3,
                yaw: action === 'turn' ? -0.79 * side : 0,
                gaze: { pitch: 0.08, yaw: 0 },
              },
              {
                id: 'other',
                x: 1.26 * side,
                z: 3,
                yaw: (-side * Math.PI) / 2,
                gaze: { pitch: 0, yaw: 0 },
              },
            ],
            panels: hidden
              ? [{ x: 0, z: 2, width: 14, height: 3.2, y: 0, depth: 0.08, loss: 50 }]
              : [],
            cases: [],
            tables: [],
            items: [],
          })
          both(
            action + side + (hidden ? 'hidden' : ''),
            w,
            (i) => {
              if (i === 0 && action === 'walk')
                w.enqueue('viewer', { action: 'walk', to: { x: 0, z: 1.4 } })
              if (i === 23 && action === 'turn')
                w.enqueue('viewer', { action: 'turn', yaw: 0.6 * side })
              if (i === (action === 'turn' ? 10 : 64))
                w.enqueue('other', { action: 'walk', to: { x: -1.5 * side, z: 3 } })
              w.step()
            },
            240,
          )
        }
      }
    return trials
  }, seconds)
  await mkdir('test-results/day', { recursive: true })
  await writeFile('test-results/day/motion.json', JSON.stringify(trials))
  for (const { name, old, next, sample } of trials) {
    const changes = (a) =>
      a.filter(([, , t]) => t.includes('change') || t.includes('reveal')).map((a) => a[0])
    const a = changes(old),
      b = changes(next)
    console.log(name, sample.length, a.length, b.length, b.slice(0, 9))
    if (name.startsWith('solo'))
      assert.ok(a.length > b.length && b.length <= Math.ceil(seconds / 20))
    else if (name.endsWith('hidden')) assert.deepEqual(b, [])
    else assert.ok(b.length > 0)
  }
})
