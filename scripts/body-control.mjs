// Keep decision code outside the page holding the simulator, playback,
// report and depth textures. A separate browser context contains only
// the compiled skill, its own choices, and incoming personal packets.
import { build } from 'vite'
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'

export async function controller(page) {
  const bundle = await build({
    configFile: false,
    publicDir: false,
    logLevel: 'silent',
    build: {
      write: false,
      minify: false,
      lib: { entry: 'src/operation/driver.ts', name: 'Control', formats: ['iife'] },
    },
  })
  const source = (Array.isArray(bundle) ? bundle[0] : bundle).output[0].code
  const pilot = await page.context().browser().newPage({ offline: true })
  await pilot.setContent(
    `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:">`,
  )
  await pilot.evaluate(source + '; window.control = Control')
  await pilot.evaluate(() => {
    if ('palace' in window || window.opener) throw Error('Operator was not isolated')
  })
  return {
    begin: (options) =>
      pilot.evaluate((options) => {
        window.decide = control.operator(options)
      }, options),
    choose: (person) => pilot.evaluate((person) => decide(person), person),
    close: () => pilot.close(),
  }
}

export async function scene(page, name, rate) {
  await page.evaluate(
    ({ name, rate }) => {
      const setup = palace.study(name)
      if (!setup) throw Error('Missing built-in room ' + name)
      palace.load(setup, { rate })
      window.pending = []
      window.comparison = []
    },
    { name, rate },
  )
}
export async function advance(page, tick, compare = false) {
  return page.evaluate(
    ({ tick, compare }) => {
      const { run } = palace
      if (tick < run.w.tick) throw Error('Operator clock reversed')
      while (run.w.tick < tick) {
        run.advance()
        if (compare) {
          const sample = run.senses.read(0)
          const png = sample.image?.png
          if (sample.image) sample.image.png = ''
          window.comparison.push([JSON.stringify(sample), png])
        }
      }
      return run.senses.read(0)
    },
    { tick, compare },
  )
}
export async function issue(page, answer, launch) {
  return page.evaluate(
    ({ answer, launch }) => {
      const { run } = palace
      if (answer.replace) {
        for (const ticket of window.pending)
          if (!run.cancel(ticket)) throw Error('Request expired before correction')
        window.pending = []
      }
      for (const { after, input } of answer.plan) {
        const ticket = run.w.commands.length
        if (!run.send(0, input, launch + after - run.w.tick))
          throw Error('Cannot execute ' + input.kind + ' · ' + run.w.gaps.at(-1))
        window.pending.push(ticket)
      }
      return run.w.tick
    },
    { answer, launch },
  )
}
export async function record(page, folder, key, verify = replayInNode) {
  const file = key + '.json'
  const data = await page.evaluate(() => JSON.stringify(palace.run.archive()))
  await verify(JSON.parse(data))
  await mkdir(folder, { recursive: true })
  await writeFile(folder + '/' + file, data + '\n')
  return file
}

async function replayInNode(original) {
  // Replay this freshly produced command sequence once in Node. Opening
  // a user-supplied archive in the viewer has a separate validation pass.
  const { Playback } = await import('../src/lab/playback.ts')
  const { labStudies } = await import('../src/content/balance.ts')
  const study = labStudies.find((s) => s.fixture.name === original.study)
  assert(study)
  const replay = new Playback(study, original.settings, undefined, original.edits)
  try {
    assert(
      JSON.stringify(replay.initial) === JSON.stringify(original.initial),
      'Different starting state',
    )
    replay.advance(original.current.tick)
    assert(
      JSON.stringify(replay.w.save()) === JSON.stringify(original.current),
      'Headless replay failed',
    )
  } finally {
    replay.free()
  }
}
