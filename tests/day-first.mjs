import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

// The fullscreen replay view is a new render. At equal resolution it
// should agree with the detached decision camera, without modifying any
// private projection or the world. Check moving hands, walking and a seek.
await visualWorker(async (page) => {
  const results = await page.evaluate(async () => {
    const { loadModel } = await import('/src/motion/rig.ts')
    const { Eyes } = await import('/src/perception/eyes.ts')
    const { Rounds } = await import('/src/day/rounds.ts')
    const model = (await loadModel('/models/consort-day.glb')).scene
    const observer = new Eyes(model)
    const sensor = new Eyes(model)
    const rounds = new Rounds()
    const start = structuredClone(rounds.world.state)
    observer.arrange(start)
    sensor.arrange(start)
    let n = 0
    const samples = []
    function compare(s) {
      const copy = JSON.stringify(s)
      for (const p of s.people) {
        observer.present(s, p, 2)
        const png = observer.renderer.domElement.toDataURL('image/png')
        const measured = sensor.detailed(s, p, ++n)
        const same = png === measured.png
        const empty = !observer.projections.at(p.id, n, [0.5, 0.5])
        samples.push({ tick: s.tick, same, empty })
      }
      if (JSON.stringify(s) !== copy) throw Error('Spectator changed the world')
    }
    compare(start)
    for (let i = 1; i <= 360; i++) {
      if (i === 55)
        rounds.world.gesture(start.people[0].id, { axis: 'pitch', degrees: 11, cycles: 1 })
      if (i === 126)
        rounds.world.gesture(start.people[1].id, { axis: 'yaw', degrees: 14, cycles: 1 })
      rounds.step()
      if ([75, 140, 360].includes(i)) compare(rounds.world.state)
    }
    compare(start)
    return samples
  })
  assert.equal(results.length, 25)
  assert.ok(
    results.every((s) => s.same && s.empty),
    JSON.stringify(results.filter((s) => !s.same || !s.empty)),
  )
  console.log(
    results.length,
    'first-person renders reproduced the sensor image at matched resolution with no aim history.',
  )
})
