import assert from 'node:assert/strict'
import { saveView } from './worker.mjs'

function identical(diff) {
  assert(
    diff.identical && diff.sameStream && diff.sameMetadata && diff.changed.every((n) => n === 0),
    JSON.stringify(diff),
  )
}

export async function privacyChecks(page) {
  const results = {}
  for (const layout of ['gallery', 'outerCourt']) {
    const { closed, opened, pictures } = await page.evaluate(async (key) => {
      const storage = await import('/src/content/storage.ts')
      const { World } = await import('/src/world/world.ts')
      const { setup, putAway, look } = storage.storage(storage[key])
      const w = new World(setup)
      w.enqueue('first', ...putAway)
      w.advance(1600)
      w.enqueue('second', ...look.slice(0, 3))
      w.advance(900)
      if (w.state.cases[0].angle !== 0 || w.events.some((e) => e.kind === 'fail'))
        throw Error('storage errand failed')
      function check(empty) {
        const saved = w.save()
        if (empty) saved.state.items = []
        const r = start(saved, { interval: 20 })
        r.capture()
        r.world.enqueue('second', ...look.slice(3))
        r.advance(60)
        const closed = structuredClone(record(r, 'second'))
        r.advance(179)
        r.channel('second').inspect = true
        r.step()
        if (r.world.state.cases[0].angle !== Math.PI / 2) throw Error('did not open')
        const opened = record(r, 'second')
        opened.inputs = opened.inputs.slice(-1)
        return { closed, opened }
      }
      const a = check(false),
        b = check(true)
      return {
        closed: await compare(a.closed, b.closed),
        opened: await compare(a.opened, b.opened),
        pictures: [a.closed, a.opened, b.opened].map((set) => set.inputs.at(-1).images.at(-1).png),
      }
    }, layout)
    for (const [i, png] of pictures.entries())
      await saveView(layout + '-' + ['closed', 'open', 'empty'][i], png)
    console.log(layout, JSON.stringify({ closed, opened }))
    identical(closed)
    assert(opened.changed.at(-1) > 50)
    results[layout] = { closed, opened }
  }

  for (const variant of ['bow', 'masked', 'late']) {
    const { diff, pair, words } = await page.evaluate(async (key) => {
      const { greeting } = await import('/src/content/greeting.ts')
      const { World } = await import('/src/world/world.ts')
      function bow(lowerEyes) {
        const setup = greeting(key === 'masked')
        const w = new World(setup)
        const play = (world) => {
          world.say('host', { text: 'Good morning.', volume: 'normal' })
          world.enqueue('host', { action: 'bow', lowerEyes })
        }
        if (key === 'late') {
          play(w)
          w.advance(180)
        }
        const r = start(w.save(), { interval: 15 })
        r.capture()
        if (key !== 'late') {
          play(r.world)
          r.advance(29)
          r.channel('guest').inspect = true
          r.advance(151)
        }
        return record(r, 'guest')
      }
      const a = bow(false),
        b = bow(true)
      return {
        diff: await compare(a, b),
        words: a.inputs.flatMap((i) => i.sensations).find((e) => e.sense === 'hearing')?.words,
        pair: [a, b].map((t) => (t.inputs[1] ?? t.inputs[0]).images.at(-1).png),
      }
    }, variant)
    for (const [i, png] of pair.entries()) await saveView(variant + '-' + ['up', 'down'][i], png)
    console.log(variant, JSON.stringify(diff))
    assert.equal(words, variant === 'late' ? undefined : 'Good morning.')
    if (variant === 'bow') {
      assert(diff.sameMetadata)
      assert(Math.max(...diff.changed) > 2)
      assert.equal(diff.changed[0], 0)
      assert.equal(diff.changed.at(-1), 0)
    } else identical(diff)
    results[variant] = diff
  }
  return results
}

export async function spectatorChecks(page) {
  const diff = await page.evaluate(async () => {
    const { gates, gateProfiles } = await import('/src/content/gates.ts')
    const { encode } = await import('/src/perception/adapter.ts')
    const { replay } = await import('/src/perception/attention.ts')
    function run(withViewer) {
      const r = start(gates(false), { profiles: gateProfiles })
      const s = r.world.state
      let viewer, renderer, lens
      if (withViewer) {
        viewer = new Stage(scene, true)
        viewer.arrange(s)
        renderer = new eyes.renderer.constructor()
        renderer.setSize(512, 320)
        lens = eyes.camera.clone()
        document.body.append(renderer.domElement)
      }
      r.capture()
      r.world.enqueue('guide', { action: 'point', hand: 'left', ticks: 40 })
      r.world.say('guide', { text: 'This way.', volume: 'normal' })
      for (let tick = 0; tick < 70; tick++) {
        if (tick === 17)
          r.world.stimulate('observer', { site: 'left cuff', direction: 'outward', strength: 0.84 })
        if (viewer && tick % 10 === 0) {
          const high = tick % 20 === 0
          lens.position.set(4 * Math.sin(tick), high ? 7 : 1.6, 5)
          lens.lookAt(0, 1, 0)
          viewer.pose(s)
          viewer.tick(tick / 60, lens.position, { x: 0, y: 1, z: 0 })
          renderer.render(viewer.scene, lens)
          const roof = (stage) => stage.scene.getObjectByName('Covered gallery').layers.mask
          if (roof(viewer) !== (high ? 2 : 1) || roof(eyes.stage) !== 1)
            throw Error('spectator cutaway leaked')
          if (tick === 40) {
            renderer.domElement.remove()
            renderer.dispose()
            renderer.forceContextLoss()
            viewer = null
          }
        }
        r.step()
      }
      const tape = JSON.parse(JSON.stringify(r.archive()))
      const recordings = []
      for (const [seat, person] of s.people.entries()) {
        const t = record(r, person.id)
        const historical = tape.moments.flatMap((m) => m.witnesses).filter((w) => w.seat === seat)
        const encoded = historical.map((w) => encode(w.selected, w.personal))
        if (JSON.stringify(t.inputs) !== JSON.stringify(encoded))
          throw Error('archive changed input')
        if (
          t.inputs.some((input) =>
            input.images.some((image) => !tape.moments.some((m) => m.state.tick === image.tick)),
          )
        )
          throw Error('missing contemporary world frame')
        const raw = JSON.parse(JSON.stringify(t.stream))
        const alt = replay(raw).map((sel, i) =>
          encode(sel, historical[i].personal, (c) => ({ ...c })),
        )
        if (JSON.stringify(alt) !== JSON.stringify(t.structured)) throw Error('adapter diverged')
        const masked = (o) =>
          JSON.stringify(o, (key, value) =>
            value?.sense === 'touch' ? [value.sense, value.tick] : value,
          )
        if (masked(t.inputs) !== masked(alt))
          throw Error('a different encoding changed the evidence')
        if (
          seat === 0 &&
          (!t.inputs.at(-1).sensations.some((e) => e.text?.includes('left cuff')) ||
            !alt.at(-1).sensations.some((e) => e.site === 'left cuff' && e.tick === 17))
        )
          throw Error('touch lost')
        recordings.push(t)
      }
      return recordings
    }
    const a = run(false),
      b = run(true)
    return Promise.all(a.map((t, i) => compare(t, b[i])))
  })
  for (const result of diff) {
    identical(result)
    assert(result.sameEvents)
  }
  console.log('Spectator in motion, cutaways, removal, replay and two touch adapters passed.')
  return diff
}

// Run the production entry point in a separate tab. Close it while the
// offscreen worker is partway through the same recording.
export async function closeViewer(page, origin) {
  const gallery = await page.context().newPage()
  await gallery.goto(origin)
  await gallery.waitForFunction(() => document.body.dataset.ready === 'true')
  const expected = await gallery.evaluate(() => {
    const c = window.court
    c.select(c.rooms.findIndex((title) => title.includes('left in view')))
    c.frame('portrait')
    c.advance(70 / 60)
    return JSON.stringify({
      inputs: c.observe().people.map((_, seat) => c.actor(seat).input()),
      tape: c.archive(),
    })
  })
  await page.evaluate(async () => {
    const { begin } = await import('/src/review.ts')
    const { trials } = await import('/src/content/recordings.ts')
    const run = begin(
      trials.find((t) => t.title.includes('left in view')),
      eyes.read,
      (s) => eyes.arrange(s),
    )
    run.advance(17)
    window.finishTrial = () => {
      run.advance(53)
      return JSON.stringify({
        inputs: run.world.state.people.map((p) => run.input(p.id)),
        tape: run.archive(),
      })
    }
  })
  await gallery.close()
  const actual = await page.evaluate(() => window.finishTrial())
  assert(actual === expected, 'Visible and headless runs diverged after closing the gallery')
  console.log('Closed the browser gallery mid-signal. Both inputs and the full archive match.')
  return { sameInputs: true, sameArchive: true }
}
