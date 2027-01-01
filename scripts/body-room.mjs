// First-person trials on the far side of a desk. Only the headless
// replay grades the outcome. No measurements feed back into the operator.
import { recovery, rooms, roomReplay } from './body-placement.mjs'
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { labStamp } from './body-cache.mjs'
import { mkdir, readFile, stat, writeFile, rename } from 'node:fs/promises'
import { offline, out } from '../tests/body-page.mjs'
import { version } from '../src/physical/world.ts'
import { levels } from '../src/operation/reach.ts'
import { controller, scene, advance, issue, record } from './body-control.mjs'

const folder = out + 'control'
await mkdir(folder, { recursive: true })
const { values } = parseArgs({
  options: {
    resume: { type: 'boolean' },
    steady: { type: 'boolean' },
    retry: { type: 'boolean' },
    clear: { type: 'boolean' },
    audit: { type: 'boolean' },
    fine: { type: 'boolean' },
    limit: { type: 'string' },
  },
})
const rate = values.fine ? 1440 : 720
// --limit counts new recordings. Keep one rate and one process active.
const limit = values.limit === undefined ? Infinity : Number(values.limit)
assert(limit === Infinity || (Number.isSafeInteger(limit) && limit > 0), 'Use a positive --limit')
let added = 0
const checkSurface = !!values.clear
const modes = checkSurface ? ['pixel'] : levels
const retry = checkSurface || !!values.retry
const steady = retry || !!values.steady
const scenarios = Object.entries(retry ? recovery : rooms)
const variants = steady ? [true] : [false, true]
const kind = checkSurface ? 'clear' : retry ? 'retry' : steady ? 'steady' : 'rooms'
const policy = (revise) => (kind === 'rooms' ? (revise ? 'update' : 'fixed') : kind)
const labels = {
  clear: 'Check the landing point',
  retry: 'After a miss',
  steady: 'Shorter strides',
  update: 'Revised',
  fixed: 'Fixed',
}
const summary = folder + '/' + kind + '-' + rate + '.json'
const decisionTicks = 8,
  executionTicks = 6
const verify = roomReplay()
const built = values.audit
  ? null
  : await labStamp(
      'scripts/body-placement.mjs',
      'scripts/body-room.mjs',
      'scripts/body-control.mjs',
      ...['around', 'driver', 'reach', 'vision', 'surface'].map(
        (s) => 'src/operation/' + s + '.ts',
      ),
    )
const results = []
async function save(data) {
  await writeFile(summary + '.part', JSON.stringify(data, null, 2) + '\n')
  await rename(summary + '.part', summary)
}
if (values.audit) {
  // Grade existing evidence without launching Chromium or changing any
  // decisions, images, recordings or source identifiers.
  const data = JSON.parse(await readFile(summary, 'utf8'))
  assert(data.rate === rate && data.version === version)
  let checked = 0
  for (const row of data.results) {
    if (values.resume && row.scored !== undefined) continue
    if (checked === limit) break
    assert(/^[a-z0-9-]+$/.test(row.key) && row.archive === row.key + '.json')
    const a = JSON.parse(await readFile(folder + '/' + row.archive, 'utf8'))
    assert.equal(a.study, row.name)
    assert.equal(a.settings.rate, rate)
    assert.equal(a.current.tick, row.finish)
    const info = verify(a, row.decisions)
    console.log(
      row.key,
      info.scored,
      'ticks',
      info.transfer === row.transfer ? 'unchanged' : 'transfer changed',
    )
    Object.assign(row, info)
    await save(data)
    checked++
  }
  console.log(
    checked,
    'audited,',
    data.results.filter((r) => r.transfer).length,
    'of',
    data.results.length,
    'placed',
  )
} else {
  if (values.resume) {
    const prior = await readFile(summary, 'utf8').then(JSON.parse, (e) => {
      if (e.code !== 'ENOENT') throw e
    })
    if (prior?.version === version && prior.rate === rate && prior.built === built) {
      for (const row of prior.results) {
        const artifacts = [row.archive, ...row.decisions.map((d) => d.eye)]
        if (
          (
            await Promise.all(
              artifacts.map((name) =>
                stat(folder + '/' + name).then(
                  (file) => file.isFile() && file.size > 0,
                  () => false,
                ),
              ),
            )
          ).every(Boolean)
        )
          results.push(row)
      }
    }
  }

  const total = scenarios.length * modes.length * variants.length
  if (results.length < total)
    await offline(async (page) => {
      const pilot = await controller(page)
      try {
        for (const [layout, study] of scenarios) {
          const name = study.fixture.name
          for (const revise of variants)
            for (const mode of modes) {
              const key = [rate, 'room', layout, mode, policy(revise)].join('-')
              if (results.some((r) => r.key === key)) continue
              if (added >= limit) return
              console.log('Starting', key)
              await scene(page, name, rate)
              await pilot.begin({ mode, revise, steady, around: true, checkSurface })
              const decisions = []
              let now = 12
              for (let i = 0; i < 8; i++) {
                const person = await advance(page, now)
                const [answer] = await Promise.all([
                  pilot.choose(person),
                  advance(page, now + decisionTicks),
                ])
                const launch = now + decisionTicks + executionTicks
                const submitted = await issue(page, answer, launch)
                const eye = key + '-' + now + '.png'
                await writeFile(
                  folder + '/' + eye,
                  Buffer.from(person.image.png.split(',')[1], 'base64'),
                )
                decisions.push({
                  instant: now,
                  frame: person.image.tick,
                  submitted,
                  launch,
                  eye,
                  ...answer,
                })
                if (!answer.plan.length) break
                now = launch + answer.wait
                if (answer.action === 'place') {
                  await advance(page, now)
                  break
                }
              }
              const end = await page.evaluate(() => {
                const { w } = palace.run
                palace.render()
                return {
                  finish: w.tick,
                  gaps: w.gaps,
                  steps: w.commands.filter((c) => c.kind === 'step').length,
                }
              })
              let grade
              const archive = await record(page, folder, key, (a) => {
                grade = verify(a, decisions)
              })
              const attempts = decisions.filter((c) => c.action === 'grasp').length
              const row = {
                key,
                layout,
                name,
                mode,
                revise,
                steady,
                decisions,
                attempts,
                retries: Math.max(0, attempts - 1),
                corrections: decisions.filter((c) => c.action === 'closer').length,
                ...end,
                ...grade,
                archive,
              }
              results.push(row)
              added++
              console.log(
                key,
                decisions.map((d) => d.action).join(' '),
                row.finish,
                'ticks',
                row.peakMm ?? '—',
                'mm lift',
                row.movedMm ?? '—',
                'mm across',
                row.transfer ? 'placed' : row.held ? 'lifted' : 'miss',
              )
              await save({ version, built, rate, decisionTicks, executionTicks, results })
            }
        }
      } finally {
        await pilot.close()
      }
    })
  if (added < limit) assert.equal(results.length, total)
  console.log(added, 'new recordings,', results.length, 'of', total, 'saved')
  for (const r of results) assert.deepEqual(r.gaps, [], r.key)
  for (const revise of variants) {
    const rows = results.filter((r) => r.revise === revise)
    console.log(
      labels[policy(revise)],
      rows.length,
      'trials',
      rows.filter((r) => r.held).length,
      'held',
      rows.filter((r) => r.transfer).length,
      'placed',
    )
  }
}
