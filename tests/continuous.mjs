// Real offscreen views, fixed actions and elapsed times. No model or captions.
import assert from 'node:assert/strict'
import { visualWorker } from '../scripts/visual-worker.mjs'

await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { begin, loadArchive } = await import('/src/review.ts')
    const { Scheduler } = await import('/src/agent/scheduler.ts')
    const { openContinuous } = await import('/src/agent/continuous.ts')
    const { experiment, motion } = await import('/src/content/experiments.ts')
    const stay = {
      observation: 'I am watching.',
      intention: 'Stay here.',
      indication: 'none',
      evidence: ['self'],
      speech: null,
      focus: 'ordinary',
      reconsider: 4,
      action: { action: 'continue' },
    }
    const local = { policy: 'local', images: 6 }
    function moving(side, gesture = false) {
      const trial = experiment({
        task: 'gates',
        side,
        screen: false,
        motion: gesture ? 'standing' : 'walking',
      })
      if (gesture)
        trial.inputs = [{ seat: 0, steps: [{ action: 'point', hand: 'right', ticks: 60 }] }]
      const run = begin(trial, eyes.read, (s) => eyes.arrange(s))
      const [a, b] = run.world.state.people
      const scheduler = new Scheduler(run, eyes.projections, a.id, local)
      const open = scheduler.request(run.input(a.id))
      for (let i = 0; i < 90; i++) {
        if (i === 20 && side !== 'quiet')
          run.world.enqueue(
            b.id,
            ...(side === 'reveal' ? [{ action: 'walk', to: { x: 1, z: 0 } }] : motion(side, false)),
          )
        const cursor = run.signals.length
        scheduler.beforeStep()
        run.step()
        scheduler.afterStep(cursor)
      }
      scheduler.resolve(open.serial, stay)
      return {
        ...scheduler.watch.counts,
        selections: run.moments.flatMap((m) =>
          m.witnesses.filter((w) => w.seat === 0).map((w) => [m.state.tick, w.selected.triggers]),
        ),
      }
    }
    // One long call spans the voice, gesture and its disappearance.
    function pending(side, screen) {
      const trial = openContinuous(
        eyes,
        { task: 'watch', activity: 'conversation', side, screen },
        local,
      )
      const { serial, packet } = trial.input()
      trial.advance(serial, 90)
      trial.advance(serial, 360)
      const { dispatch, outcome } = trial.respond(serial, stay, false)
      const next = dispatch.packet
      trial.respond(dispatch.serial, stay, true)
      loadArchive(JSON.stringify(trial.archive()))
      return { packet, next, outcome }
    }
    async function pixels(image) {
      const png = new Image()
      png.src = image.png
      await png.decode()
      const context = new OffscreenCanvas(png.width, png.height).getContext('2d')
      context.drawImage(png, 0, 0)
      return new Uint32Array(context.getImageData(0, 0, png.width, png.height).data.buffer)
    }
    async function compare(screen) {
      const a = pending('left', screen),
        b = pending('right', screen)
      const changes = []
      for (const [index, image] of a.next.images.entries()) {
        const left = await pixels(image),
          right = await pixels(b.next.images[index])
        changes.push(left.reduce((n, v, i) => n + (v !== right[i]), 0))
      }
      const plain = (value) => JSON.stringify(value, (k, v) => (k === 'png' ? null : v))
      return {
        opening: JSON.stringify(a.packet) === JSON.stringify(b.packet),
        metadata: plain(a.next) === plain(b.next),
        equal: JSON.stringify(a.next) === JSON.stringify(b.next),
        tick: a.next.tick,
        triggers: a.next.triggers,
        times: a.next.images.map((i) => i.tick),
        changes,
        words: a.next.sensations.filter((s) => s.words).map((s) => s.words),
        targets: a.next.targets.map((t) => t.frame),
      }
    }
    function late(alternate) {
      const trial = openContinuous(eyes, { task: 'late', alternate }, local)
      const { serial } = trial.input()
      const uv = [0.5, 0.5]
      const original = eyes.projections.at('reader', 1, uv)
      trial.advance(serial, 200)
      trial.advance(serial, 300)
      const { dispatch, outcome } = trial.respond(
        serial,
        {
          ...stay,
          action: { action: 'reach', hand: 'right', frame: 1, uv },
        },
        false,
      )
      const p = dispatch.packet
      trial.advance(dispatch.serial, 240)
      const reply = trial.respond(dispatch.serial, stay, true)
      const tape = loadArchive(JSON.stringify(trial.archive()))
      return {
        original,
        outcome,
        words: p.sensations.filter((s) => s.words).map((s) => s.words),
        tick: p.tick,
        second: reply.outcome,
        counts: trial.counts(),
        transfers: tape.effects.filter((e) => e.kind === 'transfer'),
        final: tape.moments.at(-1).state.items[0].location,
      }
    }
    function reach(alternate) {
      const trial = openContinuous(eyes, { task: 'move', alternate }, local)
      const { serial } = trial.input()
      const uv = alternate ? [0.625, 0.453] : [0.398, 0.507]
      trial.advance(serial, 14)
      const { dispatch } = trial.respond(
        serial,
        {
          ...stay,
          action: { action: 'reach', hand: 'right', frame: 1, uv },
        },
        false,
      )
      const { tick, triggers, self } = dispatch.packet
      trial.respond(dispatch.serial, stay, true)
      return { tick, triggers, self }
    }
    Object.assign(window, { moving, compare, late, reach })
  })

  const motion = await page.evaluate(() =>
    ['quiet', 'left', 'right', 'reveal'].map((s) => moving(s)),
  )
  console.log('Walking', motion)
  const [quiet, left, right, reveal] = motion
  assert(quiet.motion > 0 && quiet.rawChanges >= 8)
  assert.equal(quiet.changes + quiet.reveals, 0)
  assert.equal(left.changes, 1)
  assert.deepEqual(left.selections, right.selections)
  assert(left.selections.some(([tick, triggers]) => tick === 30 && triggers.includes('change')))
  assert(reveal.selections.some(([tick, triggers]) => tick === 50 && triggers.includes('reveal')))
  const [alone, together] = await page.evaluate(() => [moving('quiet', true), moving('left', true)])
  assert.equal(alone.changes + alone.reveals, 0)
  assert(together.selections.some(([tick, triggers]) => tick === 30 && triggers.includes('change')))
  for (const screen of [false, true]) {
    const comparison = await page.evaluate((screen) => compare(screen), screen)
    console.log(screen ? 'Screened' : 'Visible', comparison)
    assert(comparison.opening && comparison.metadata)
    assert.equal(comparison.equal, screen)
    assert.deepEqual(comparison.words, ['This way.'])
    assert.equal(comparison.tick, 370)
    assert.deepEqual(comparison.targets, [38])
    assert.equal(comparison.changes.at(-1), 0)
    assert.equal(comparison.changes[0] === 0, screen)
    if (!screen) assert(comparison.times[0] > 130 && comparison.times[0] < 170)
  }
  for (const alternate of [false, true]) {
    const grasp = await page.evaluate((alternate) => reach(alternate), alternate)
    assert.deepEqual(grasp.triggers, ['progress'])
    assert.equal(grasp.self.activity, 'idle')
    assert.equal(grasp.self.last, 'grasp')
    const r = await page.evaluate((alternate) => late(alternate), alternate)
    console.log('Delayed aim', r.original, r.second.during.failure, r.final)
    assert.deepEqual(r.outcome.aim.point, r.original)
    assert.equal(r.outcome.accepted, true)
    assert.equal(r.outcome.stale, null)
    assert.equal(r.outcome.resolved, 300)
    assert.equal(r.second.stale, 'action')
    assert.equal(r.second.during.failure, 'miss')
    assert.deepEqual(r.words, ['Please wait a moment.'])
    assert.equal(r.counts.reasoning.delayedWords, 1)
    assert.equal(r.transfers.length, 2)
    assert(r.transfers.every((e) => e.actor === 'neighbour'))
    assert(r.final.at.x > 0.15)
  }
})
