// Package local first-person experiments for the offline lab. Keep visual
// evidence and inspection data separate from the command-only examples.
import assert from 'node:assert/strict'
import { access, readFile, writeFile, mkdir } from 'node:fs/promises'
import { version } from '../src/physical/world.ts'
import { timing } from '../src/physical/senses.ts'
import { levels } from '../src/operation/reach.ts'
import { targetTrial } from '../src/content/operation.ts'
import { rooms, recovery } from './body-placement.mjs'

const dir = 'test-results/body/control/'
const read = async (path) => JSON.parse(await readFile(dir + path, 'utf8'))
const labels = {
  fixed: 'Fixed',
  update: 'Revised',
  steady: 'Short strides + retry',
  retry: 'After a miss',
  clear: 'Check the landing point',
}
const modes = { joint: 'Joint drives', wrist: 'Wrist', pixel: 'Pixel' }

export async function examples({ partial = false, save = true } = {}) {
  const library = [],
    runs = []
  const ids = new Set()
  for (const rate of [720, 1440])
    for (const type of ['reach', 'rooms', 'steady', 'retry', 'clear']) {
      const file = type + '-' + rate + '.json'
      const data = await read(file).catch((e) => {
        if (!partial || e.code !== 'ENOENT') throw e
      })
      if (!data) continue
      const near = type === 'reach'
      const clear = type === 'clear'
      const retry = type === 'retry' || clear
      assert.equal(data.version, version)
      assert.equal(data.rate, rate)
      if (!partial)
        assert.equal(
          data.results.length,
          clear ? 2 : retry ? 6 : type === 'steady' ? 18 : 36,
          file + ' is incomplete',
        )
      for (const r of data.results) {
        if (clear) assert.equal(r.mode, 'pixel')
        const policy = retry || type === 'steady' ? type : r.revise ? 'update' : 'fixed'
        const mode = r.mode
        assert(levels.includes(mode))
        assert(near ? [0, 3, 6].includes(r.cm) : Object.hasOwn(retry ? recovery : rooms, r.layout))
        const stem = near ? [r.covered ? 'blind' : 'open', r.cm] : ['room', r.layout]
        const key = [rate, ...stem, mode, policy].join('-')
        assert.equal(r.archive, key + '.json')
        assert.equal(r.key, key)
        assert(!ids.has(key))
        ids.add(key)
        const study = near ? targetTrial(r.cm, r.covered) : (retry ? recovery : rooms)[r.layout]
        assert.equal(r.name, study.fixture.name)
        const a = await read(r.archive)
        const finish = near ? data.finish : r.finish
        assert.equal(a.format, 'palace-body/2')
        assert.equal(a.engine, version)
        assert.equal(a.study, r.name)
        assert.equal(a.current.tick, finish)
        assert.deepEqual(a.clock, timing)
        assert.deepEqual(a.settings, { rate, noSlip: true, stepRule: 'force' })
        assert.deepEqual(r.gaps, [])
        if (!near && !partial) {
          const grasp = r.decisions.find((d) => d.action === 'grasp')
          assert(Number.isFinite(r.finalHipMm))
          assert.equal(r.scored, grasp ? finish - grasp.submitted : 0, 'Audit ' + key)
        }
        assert(a.edits.every((e) => 'cancel' in e || ('order' in e && e.actor === 0)))
        const decisions = []
        for (const d of r.decisions) {
          // Close-range packets match across the interfaces. The wrist
          // revision is the one retained as the common visual reference.
          const eye =
            (near ? [rate, ...stem, 'wrist', 'update'].join('-') : key) + '-' + d.instant + '.png'
          if (!near) assert.equal(d.eye, eye)
          await access(dir + eye)
          assert.equal(d.submitted - d.instant, data.decisionTicks)
          const orders = d.plan.map(({ after, input }) => ({ kind: input.kind, after }))
          const action =
            d.action ?? (d.replace ? 'replace' : d.plan.length ? 'aim' : d.mark ? 'keep' : 'hidden')
          decisions.push({
            instant: d.instant,
            frame: d.frame,
            submitted: d.submitted,
            launch: d.launch ?? data.launch,
            action,
            eye,
            mark: d.mark,
            landing:
              action === 'place'
                ? d.plan.find((o) => o.input.kind === 'pixel')?.input.uv
                : undefined,
            orders,
          })
        }
        const name = labels[policy] + ' · ' + modes[mode]
        library.push({ key, study: r.name, name, finish, rate, edits: a.edits })
        runs.push({ ...r, decisions, finish, rate, near, policy })
      }
    }
  if (save) {
    await mkdir(dir, { recursive: true })
    await writeFile(dir + 'library.json', JSON.stringify(library) + '\n')
  }
  return { runs, library }
}
