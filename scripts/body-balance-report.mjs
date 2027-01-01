import { readFile, writeFile } from 'node:fs/promises'
import { hz, sub, yaw } from '../src/physical/schema.ts'

// Ship a small copy of the readings with the page so it works on file://.
// Keep full precision, commands and restore points in the adjacent JSON.
const dir = 'test-results/body/'
const { cases, rates } = JSON.parse(await readFile(dir + 'balance.json', 'utf8'))
const trials = cases.map(
  ({ study, rate, balance, bodies, loads, heights, rows, firstContact }) => ({
    name: study.fixture.name,
    note: study.note,
    duration: study.duration,
    rate,
    balance,
    loads,
    firstContact,
    bodies: bodies.map((body, i) => ({
      ...body,
      limited: study.commands.some(
        (c) => c.actor === i && c.kind === 'off' && c.system === 'recovery',
      ),
      samples: rows[i].map((r) => {
        const origin = rows[i][0]
        const [left, , forward] = yaw(sub(r.hip, origin.hip), -origin.heading)
        const metrics = [
          r.hip[1] * 1000,
          r.tilt,
          r.aid,
          100 * r.effort,
          left * 1000,
          forward * 1000,
        ]
        if (heights.length) metrics.push(heights[r.tick].at(-1) * 1000)
        return metrics.map((x) => +x.toFixed(2))
      }),
    })),
  }),
)
const html = await readFile('src/lab/balance.html', 'utf8')
const data = JSON.stringify({ hz, rates, trials }).replaceAll('<', '\\u003c')
await writeFile(
  dir + 'Balance.html',
  html.replace('<!-- trials -->', () => data),
)
console.log('Open ' + dir + 'Balance.html')
