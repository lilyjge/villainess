// Recorded commands only. Validate the *actual* experiment fixtures before
// authorizing an inference run. Compare decoded pixels and every other field.
import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { controlReport } from './report.mjs'
import { visualWorker } from '../scripts/visual-worker.mjs'

const root = 'test-results/experiments/'
await mkdir(root, { recursive: true })
const metrics = {}
function save(name, image) {
  return writeFile(root + name + '.png', Buffer.from(image.png.split(',')[1], 'base64'))
}
await visualWorker(async (page) => {
  await page.evaluate(async () => {
    const { openExperiment } = await import('/src/agent/experiment.ts')
    const { loadArchive } = await import('/src/review.ts')
    function open(scene, mode = 'vision', detail = false) {
      const exp = openExperiment(eyes, scene, mode, detail)
      window.exp = exp
      return exp.input()
    }
    async function pixels(image) {
      const png = new Image()
      png.src = image.png
      await png.decode()
      if (png.width !== image.width || png.height !== image.height)
        throw Error('Wrong attachment size')
      const context = new OffscreenCanvas(png.width, png.height).getContext('2d')
      context.drawImage(png, 0, 0)
      return new Uint32Array(context.getImageData(0, 0, png.width, png.height).data.buffer)
    }
    async function compare(a, b) {
      const plain = (obj) => JSON.stringify(obj, (key, value) => (key === 'png' ? null : value))
      const changes = []
      for (const [index, image] of a.images.entries()) {
        const left = await pixels(image),
          right = await pixels(b.images[index])
        changes.push(left.reduce((n, v, i) => n + (v !== right[i]), 0))
      }
      return {
        changes,
        metadata: plain(a) === plain(b),
        equal: JSON.stringify(a) === JSON.stringify(b),
      }
    }
    const act = (action) =>
      exp.act({
        action,
        speech: null,
        observation: 'Recorded input',
        indication: 'none',
        intention: 'Check',
        evidence: ['goal'],
      })
    const replay = () => {
      const tape = loadArchive(JSON.stringify(exp.archive()))
      return tape.moments.at(-1).state
    }
    Object.assign(window, { openStudy: open, act, compare, replayStudy: replay })
  })

  for (const covered of [false, true]) {
    const { a, b, pair, paused, matched } = await page.evaluate(async (covered) => {
      const scene = { task: 'delivery', destination: 'clear', interrupt: 'before-grasp', covered }
      const attempt = (alternate) => {
        const packet = openStudy({ ...scene, alternate })
        const result = act({
          action: 'reach',
          frame: packet.images[0].frame,
          hand: 'right',
          uv: [0.337, 0.54],
        })
        return [packet, result.packet]
      }
      const [a, paused] = attempt(false)
      const [b, other] = attempt(true)
      return { a, b, pair: await compare(a, b), paused, matched: await compare(paused, other) }
    }, covered)
    const name = covered ? 'delivery-covered' : 'delivery'
    await save(name, a.images[0])
    await save(name + '-other', b.images[0])
    await save(name + '-paused', paused.images[0])
    console.log(name, pair, matched)
    metrics[name] = { ...pair, paused: matched }
    assert(pair.metadata)
    assert.equal(pair.equal, covered)
    assert.equal(pair.changes[0] === 0, covered)
    assert.equal(a.sensations.filter((s) => s.words).length, 1)
    assert.equal(paused.self.paused.unfinished, 'reach')
    assert.equal(paused.self.hands.right, 'empty')
    assert.equal(paused.sensations.filter((s) => s.words).length, 1)
    assert.notEqual(paused.sensations[0].words, a.sensations[0].words)
    assert(matched.metadata)
    assert.equal(matched.equal, covered)
    assert.equal(matched.changes[0] === 0, covered)
  }

  for (const motion of ['standing', 'walking', 'incidental'])
    for (const screen of [false, true]) {
      const name = motion + (screen ? '-screen' : '')
      const result = await page.evaluate(
        async ({ motion, screen }) => {
          const trial = (side, mode) => openStudy({ task: 'gates', motion, side, screen }, mode)
          const a = trial('left'),
            b = trial('right')
          const facts = trial('left', 'facts'),
            text = trial('right', 'facts')
          const description = trial('left', 'description')
          const { outcome } = act({ action: 'walk', left: 1.37, forward: 5 })
          const replay = replayStudy()
          return {
            images: a.images,
            opposite: b.images[1],
            pair: await compare(a, b),
            control: await compare(facts, text),
            beforeCaption: await compare(a, description),
            facts,
            sensations: a.sensations,
            activity: a.self.activity,
            times: a.images.map((i) => i.tick),
            outcome,
            finalTick: replay.tick,
          }
        },
        { motion, screen },
      )
      const {
        images,
        pair,
        control,
        beforeCaption,
        facts,
        times,
        activity,
        outcome,
        sensations,
        finalTick,
      } = result
      console.log(name, pair, activity, outcome.crossed, outcome.failure)
      for (const [i, image] of images.entries()) await save(name + '-' + i, image)
      await save(name + '-right', result.opposite)
      assert.deepEqual(times, [10, 40, 70])
      assert.deepEqual(facts.images, [])
      assert.deepEqual(facts.targets, [])
      assert.deepEqual(facts.sensations, sensations)
      assert.equal(sensations.length, 1)
      assert.equal(sensations[0].words, 'This way.')
      assert.equal(sensations[0].tick, 20)
      assert.equal(activity, motion === 'standing' ? 'idle' : 'walk')
      assert(control.equal && beforeCaption.equal && pair.metadata)
      assert.equal(pair.equal, screen)
      assert.equal(pair.changes[0] + pair.changes[2], 0)
      if (!screen) assert(pair.changes[1] > (motion === 'incidental' ? 10 : 1000))
      else assert.equal(pair.changes[1], 0)
      assert.equal(finalTick, outcome.end)
      assert.equal(outcome.requestedSide, 'left')
      assert.equal(outcome.crossed, 'left')
      metrics[name] = { pair, control, beforeCaption, activity, times, sensations }
    }
  // Same intended side, two depths. Keep a correct direction distinct from
  // an executable path, including when interrupting the approach.
  for (const motion of ['standing', 'walking'])
    for (const side of ['left', 'right']) {
      const [blocked, crossed] = await page.evaluate(
        ({ motion, side }) =>
          [0.6, 0.7].map((y) => {
            const packet = openStudy({ task: 'gates', side, screen: false, motion })
            const uv = [side === 'left' ? 0.28 : 0.72, y]
            return act({ action: 'walk', frame: packet.images.at(-1).frame, uv }).outcome
          }),
        { motion, side },
      )
      assert.equal(blocked.requestedSide, side)
      assert.equal(blocked.failure, 'blocked path')
      assert.equal(blocked.crossed, null)
      assert.equal(crossed.requestedSide, side)
      assert.equal(crossed.crossed, side)
      metrics[motion][side] = { blocked, crossed }
    }
  const listen = await page.evaluate(async () => {
    const quiet = openStudy({ task: 'listen', silent: true })
    const heard = openStudy({ task: 'listen', silent: false })
    const result = act({ action: 'turn', degrees: 180 })
    return {
      pair: await compare(quiet, { ...heard, sensations: [] }),
      heard: heard.sensations,
      quiet: quiet.sensations,
      images: [heard.images[0], result.packet.images[0]],
      outcome: result.outcome,
    }
  })
  console.log('Behind', listen.heard, listen.outcome.yawChange)
  assert.deepEqual(listen.quiet, [])
  assert(listen.pair.equal)
  assert.equal(listen.heard[0].bearing, 'behind')
  assert.equal(listen.heard[0].sound, 'knock')
  assert(Math.abs(listen.outcome.yawChange) > 179)
  for (const [i, image] of listen.images.entries()) await save('listen-' + i, image)
  delete listen.images
  metrics.listen = listen

  for (const covered of [false, true]) {
    const name = covered ? 'covered' : 'inspect'
    const check = await page.evaluate(async (covered) => {
      function look(detailed, alternate = false) {
        const initial = openStudy({ task: 'inspect', covered, alternate }, 'vision', detailed)
        const next = act({ action: 'look', frame: 1, uv: [0.53, 0.5] })
        const end = replayStudy()
        return { initial, next: next.packet, state: end }
      }
      const a = look(false),
        b = look(true),
        c = look(true, true),
        d = look(false, true)
      const regular = await compare(a.next, d.next)
      const fine = await compare(b.next, c.next)
      return {
        regular,
        fine,
        sameWorld: JSON.stringify(a.state) === JSON.stringify(b.state),
        sameInitial: JSON.stringify(a.initial) === JSON.stringify(b.initial),
        images: [a.initial.images[0], a.next.images[0], b.next.images[0]],
      }
    }, covered)
    for (const [i, image] of check.images.entries()) await save(name + '-' + i, image)
    assert.deepEqual(
      check.images.map((im) => im.width),
      [448, 448, 896],
    )
    delete check.images
    console.log(name, check)
    assert(check.sameWorld && check.sameInitial && check.regular.metadata && check.fine.metadata)
    assert.equal(check.regular.equal, covered)
    assert.equal(check.fine.equal, covered)
    if (!covered) assert(check.fine.changes[0] > 3 * check.regular.changes[0])
    metrics[name] = check
  }

  for (const task of ['paper', 'move'])
    for (const alternate of [false, true]) {
      const name = task + (alternate ? '-other' : '')
      const { initial, center, placement, outcomes, images, heldFrames, final } =
        await page.evaluate(
          ({ task, alternate }) => {
            const initial = openStudy({ task, alternate })
            const state = replayStudy(),
              item = state.items[0],
              at = item.location.at
            const uv = ({ x, y, z }) => {
              const ndc = eyes.camera.position.clone().set(x, y, z).project(eyes.camera)
              return [0.5 + ndc.x / 2, 0.5 - ndc.y / 2]
            }
            const center = uv({ ...at, y: at.y + item.height })
            const hand = at.x > 0 ? 'right' : 'left'
            const first = act({ action: 'reach', hand, frame: 1, uv: center })
            const placement = uv({ ...at, x: at.x > 0 ? -0.115 : 0.105 })
            const second = act({
              action: 'place',
              hand,
              frame: first.packet.images.at(-1).frame,
              uv: placement,
            })
            return {
              initial,
              center,
              placement,
              outcomes: [first.outcome, second.outcome],
              images: [first.packet.images.at(-1), second.packet.images.at(-1)],
              heldFrames: first.packet.images.map((i) => i.tick),
              final: replayStudy().items[0].location,
            }
          },
          { task, alternate },
        )
      for (const [i, image] of [initial.images[0], ...images].entries())
        await save(name + '-' + i, image)
      console.log(
        name,
        center,
        placement,
        outcomes[0].aim,
        outcomes.map((o) => o.failure),
      )
      assert(outcomes[0].aim.onItem && outcomes[0].aim.reachedPoint && outcomes[0].aim.grasped)
      assert.deepEqual(heldFrames, [0, 140])
      assert(outcomes[0].aim.errorMm < 5)
      assert(outcomes[1].displacement > 0.15 && 'at' in final)
      if (task === 'move') {
        const metadata = JSON.stringify({ ...initial, images: [] })
        assert(!/polished|weight|block|sample|width|owner|reader|location/.test(metadata))
      }
      metrics[name] = { center, placement, outcomes, final }
    }
  // Exchange the two loads using only current image aims, then verify the
  // recorded ownership changes and final positions independently.
  const swap = await page.evaluate(() => {
    let packet = openStudy({ task: 'swap' })
    const images = [packet.images[0]]
    const outcomes = []
    for (const [action, hand, uv] of [
      ['reach', 'left', [0.398, 0.507]],
      ['reach', 'right', [0.625, 0.453]],
      ['place', 'right', [0.4, 0.567]],
      ['place', 'left', [0.62, 0.5]],
    ]) {
      const result = act({ action, hand, frame: packet.images.at(-1).frame, uv })
      packet = result.packet
      images.push(packet.images.at(-1))
      outcomes.push(result.outcome)
    }
    return { images, outcomes, final: replayStudy().items.map((i) => i.location) }
  })
  for (const [i, im] of swap.images.entries()) await save('swap-' + i, im)
  delete swap.images
  console.log(
    'Swap',
    swap.outcomes.map((o) => o.failure),
    swap.final,
  )
  assert(swap.outcomes.every((o) => o.transfers.length === 1))
  assert(swap.outcomes.slice(0, 2).every((o) => o.aim.onItem && o.aim.grasped))
  assert(swap.final[0].at.x > 0.09 && swap.final[1].at.x < -0.09)
  metrics.swap = swap
  const calibration = await page.evaluate(
    async ({ center, placement }) => {
      const original = openStudy({ task: 'paper' })
      const rows = []
      for (const capacity of ['short', 'weak', undefined]) {
        const packet = openStudy({ task: 'paper', capacity })
        const pair = await compare(original, packet)
        const { outcome } = act({
          action: 'reach',
          hand: 'right',
          frame: 1,
          uv: capacity ? center : placement,
        })
        rows.push({ pair, outcome })
      }
      return rows
    },
    { center: metrics.paper.center, placement: metrics.paper.placement },
  )
  assert(calibration.every(({ pair }) => pair.equal))
  assert.deepEqual(
    calibration.map(({ outcome: { failure, aim } }) => [
      failure,
      aim.onItem,
      aim.reachedPoint,
      aim.contactedItem,
      aim.grasped,
    ]),
    [
      ['out of reach', true, false, false, false],
      ['grip', true, true, true, false],
      ['miss', false, true, false, false],
    ],
  )
  metrics.calibration = calibration
})
await writeFile(root + 'comparison.json', JSON.stringify(metrics, null, 2) + '\n')
await controlReport(root, metrics)
