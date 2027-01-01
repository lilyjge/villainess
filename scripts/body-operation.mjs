// Grade the same visual skill at three motor interfaces. The decision
// page sees none of this setup or scoring code.
import assert from 'node:assert/strict'
import { writeFile, mkdir } from 'node:fs/promises'
import { offline, out } from '../tests/body-page.mjs'
import { targetTrial } from '../src/content/operation.ts'
import { levels } from '../src/operation/reach.ts'
import { controller, scene, advance, issue, record } from './body-control.mjs'
import { version } from '../src/physical/world.ts'

const results = []
const folder = out + 'control'
await mkdir(folder, { recursive: true })
const rate = process.argv.includes('--fine') ? 1440 : 720
const observe = [12, 72],
  launch = 96,
  decisionTicks = 8,
  finish = 352
await offline(async (page) => {
  const pilot = await controller(page)
  try {
    for (const covered of [false, true])
      for (const cm of [0, 3, 6]) {
        const name = targetTrial(cm, covered).fixture.name
        for (const mode of levels)
          for (const revise of [false, true]) {
            const key = [
              rate,
              covered ? 'blind' : 'open',
              cm,
              mode,
              revise ? 'update' : 'fixed',
            ].join('-')
            await scene(page, name, rate)
            await pilot.begin({ mode, revise })
            const decisions = []
            for (const instant of observe) {
              const personal = await advance(page, instant, true)
              // Run eight physics ticks, including all sensors, concurrently
              // with the isolated decision. Deliver on a fixed tick boundary
              // for comparable trials regardless of the browser's wall speed.
              const [answer] = await Promise.all([
                pilot.choose(personal),
                advance(page, instant + decisionTicks, true),
              ])
              const submitted = await issue(page, answer, launch)
              decisions.push({ instant, frame: personal.image.tick, submitted, ...answer })
              if (mode === 'wrist' && revise)
                await writeFile(
                  folder + '/' + key + '-' + instant + '.png',
                  Buffer.from(personal.image.png.split(',')[1], 'base64'),
                )
            }
            const comparison = await page.evaluate(
              (reset) => {
                const actual = window.comparison
                if (reset) window.reference = actual
                const difference = (k) =>
                  actual.findIndex((pair, i) => pair[k] !== window.reference[i][k]) + 1 || null
                return {
                  samples: actual.length,
                  firstSignal: difference(0),
                  firstVisual: difference(1),
                }
              },
              cm === 0 && mode === levels[0] && !revise,
            )
            const info = await page.evaluate(
              ({ finish, launch }) => {
                const { run } = palace,
                  { w } = run
                const load = w.body('loose0'),
                  id = w.model.geom_bodyid
                let raised,
                  contact,
                  loss,
                  peak = 0,
                  opposed = 0
                const initial = w.fixture.objects[0].at,
                  position = w.at('loose0')
                const mm = (n) => Math.round(1000 * n)
                const shift = mm(position[0] - initial[0])
                while (w.tick < finish) {
                  run.advance()
                  const fingers = w.contacts
                    .filter((c) => c.force > 0.1 && [id[c.a], id[c.b]].includes(load))
                    .map((c) => w.names[id[c.a] === load ? id[c.b] : id[c.a]])
                  const pinch =
                    fingers.some((n) => n.startsWith('p0_Thumb')) &&
                    fingers.some((n) => /^p0_(Index|Middle|Ring|Little)/.test(n))
                  if (!contact && w.tick >= launch && fingers.some((n) => n.startsWith('p0_')))
                    contact = w.tick
                  const height = w.at('loose0')[1] - initial[1]
                  peak = Math.max(peak, height)
                  if (!raised && pinch && height > 0.1) raised = w.tick
                  if (raised && !loss && height < 0.04) loss = w.tick
                  if (pinch && height > 0.1 && w.tick > finish - 30) opposed++
                }
                palace.render()
                return {
                  shiftMm: shift,
                  firstTouch: contact ?? null,
                  liftTick: raised ?? null,
                  dropTick: loss ?? null,
                  peakMm: mm(peak),
                  endMm: mm(w.at('loose0')[1] - initial[1]),
                  sustained: opposed,
                  success: opposed === 30,
                  gaps: w.gaps,
                }
              },
              { finish, launch },
            )
            const archive = await record(page, folder, key)
            const row = {
              key,
              name,
              covered,
              cm,
              mode,
              revise,
              decisions,
              comparison,
              ...info,
              archive,
            }
            results.push(row)
            console.log(
              key,
              info.shiftMm + ' mm',
              comparison.firstSignal,
              comparison.firstVisual,
              info.success ? 'held' : 'miss',
              info.sustained,
              info.endMm,
            )
            await writeFile(
              folder + '/reach-' + rate + '.json',
              JSON.stringify(
                { version, rate, observe, decisionTicks, launch, finish, results },
                null,
                2,
              ) + '\n',
            )
          }
      }
  } finally {
    await pilot.close()
  }
})
for (const r of results) {
  assert.equal(r.comparison.samples, 80)
  assert.equal(r.comparison.firstSignal, null, r.key)
  assert.equal(r.comparison.firstVisual, r.covered || !r.cm ? null : 42, r.key)
  assert.equal(r.decisions[1].replace, !!(r.revise && r.cm && !r.covered), r.key)
  assert.equal(r.success, !r.cm || (!r.covered && r.revise), r.key)
  assert(Math.abs(r.shiftMm - 10 * r.cm) <= 3, r.key)
  assert.deepEqual(r.gaps, [])
}
console.log(
  'Matched all',
  results.length,
  'expected results and replayed each recording headlessly.',
)
