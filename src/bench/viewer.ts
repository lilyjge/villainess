import {
  engines,
  trials,
  applicable,
  hz,
  ticks,
  setup,
  startX,
  height,
  limit,
  type Trial,
} from './fixture.ts'
import { run, versions, type Sample } from './run.ts'
import { measure } from './measure.ts'
import { stage } from './scene.ts'
const select = (id: string) => document.querySelector<HTMLSelectElement>('#' + id)!
const input = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!
const button = (id: string) => document.querySelector<HTMLButtonElement>('#' + id)!
const trial = select('trial'),
  rate = select('rate'),
  view = select('view'),
  pair = select('pair'),
  seek = input('seek')
const draw = stage()
const main = document.querySelector('main')!
const play = button('play')
let custom: Trial = { name: 'Custom' },
  t = trials[0],
  steps = 12,
  playing = false,
  anchor = 0
for (const item of [...trials, custom]) trial.add(new Option(item.name))
trial.options[trials.length].disabled = true
function solve() {
  return engines
    .filter((e) => applicable(e, t))
    .map((engine) => {
      const rows = run(engine, t, steps)
      return { engine, rows, summary: measure(engine, t, rows) }
    })
}
let runs: ReturnType<typeof solve>
type Trace = [string, (s: Sample) => number]
function traces(): Trace[] {
  if (t.pendulum || (!t.drop && pair.value === 'Joint'))
    return [
      ['Angle · rad', (s) => s.q],
      t.pendulum ? ['Speed · rad/s', (s) => s.w] : ['Drive · N m', (s) => s.torque],
    ]
  if (t.drop)
    return [
      ['Clearance · mm', (s) => (s.y - height) * 1000],
      ['Desk · N', (s) => s.force],
    ]
  if (pair.value === 'Reaction')
    return [
      ['Base · mm', (s) => s.base * 1000],
      ['Support · N', (s) => s.support],
    ]
  return [
    t.stop ? ['Pad X · mm', (s) => s.tipX * 1000] : ['Travel X · mm', (s) => (s.x - startX) * 1000],
    ['Contact · N', (s) => s.force],
  ]
}
function charts() {
  const series = traces()
  const mean = pair.value === 'Tick mean' && !pair.disabled
  if (mean) series[1] = ['Mean contact · N', (s) => s.force]
  const data = runs.map(({ rows }) =>
    mean
      ? rows
          .filter((_, i) => i % steps === 0)
          .map((s, i) => ({
            ...s,
            force: i ? (s.impulse - rows[(i - 1) * steps].impulse) * hz : 0,
          }))
      : rows,
  )
  const limits = series.map(([, value]) => {
    const values = data.flatMap((rows) => rows.map(value))
    const low = Math.min(0, ...values),
      high = Math.max(0, ...values)
    return [low, high === low ? 1 : high]
  })
  runs.forEach(({ rows, engine }, i) => {
    const article = main.children[i]
    series.forEach(([label, value], j) => {
      const canvas = article.querySelectorAll<HTMLCanvasElement>('.plot')[j]
      const hide = engine === 'Driven' && j === 1 && !mean && pair.value !== 'Contact'
      const width = canvas.clientWidth,
        h = canvas.clientHeight
      canvas.width = width * 2
      canvas.height = h * 2
      const c = canvas.getContext('2d')!
      c.scale(2, 2)
      const [lo, hi] = limits[j]
      c.font = '13px system-ui'
      c.fillStyle = '#334a45'
      c.fillText(label, 0, 15)
      canvas.onclick = null
      if (hide) {
        c.fillText('No actuator or support reading', 0, 55)
        return
      }
      c.textAlign = 'right'
      const samples = data[i].map(value)
      const peak = Math.max(...samples.map(Math.abs))
      c.fillText('peak ' + (peak < 0.0001 ? '0' : Number(peak.toPrecision(4))), width, 15)
      const y = (v: number) => h - 5 - ((h - 33) * (v - lo)) / (hi - lo)
      c.fillStyle = '#dddcd3'
      c.fillRect(0, y(0), width, 1)
      const event = t.cancel ?? t.remove
      if (event) {
        c.fillStyle = '#ad3f26'
        c.fillRect((width * event) / ticks, 24, 1, h - 24)
      }
      c.lineWidth = 1.7
      c.strokeStyle = j ? '#b5572e' : '#187461'
      c.beginPath()
      samples.forEach((v, k) => c.lineTo((width * k) / (samples.length - 1), y(v)))
      c.stroke()
      canvas.onclick = (e) => {
        pause()
        show(Math.round((e.offsetX / width) * (rows.length - 1)))
      }
    })
  })
}
function show(index: number) {
  index = Math.max(0, Math.min(index, ticks * steps))
  seek.value = String(index)
  document.querySelector('output')!.textContent = (index / (hz * steps)).toFixed(4) + ' s'
  runs.forEach(({ rows, engine }, i) => {
    const a = main.children[i],
      s = rows[index]
    draw(a.querySelector('canvas')!, t, s, view.value)
    a.querySelectorAll<HTMLElement>('.cursor').forEach(
      (el) => (el.style.left = (100 * index) / (ticks * steps) + '%'),
    )
    const status = t.pendulum
      ? 'Passive'
      : t.drop
        ? 'Drop'
        : t.cancel && index >= t.cancel * steps
          ? 'Cancelled'
          : engine === 'Driven'
            ? 'Prescribed'
            : Math.abs(s.torque) >= limit
              ? 'At limit'
              : s.torque
                ? 'Tracking'
                : 'Coasting'
    a.querySelector('b')!.textContent = status
    a.querySelector('span')!.textContent = t.pendulum
      ? s.q.toFixed(4) + ' rad'
      : t.drop
        ? ((s.y - height) * 1000).toFixed(1) + ' mm'
        : s.force.toFixed(2) + ' N · ' + s.impulse.toFixed(3) + ' N s'
  })
}
function measurements() {
  type Result = ReturnType<typeof measure>
  const metrics: [string, keyof Result, number?][] = t.pendulum
    ? [['Period (s)', 'period']]
    : t.drop
      ? [
          ['Impact (s)', 'first'],
          ['Rebound (mm)', 'rebound', 1000],
          ['Penetration (mm)', 'penetration', 1000],
          ['Rest height error (mm)', 'rest', 1000],
          ['Maximum drift (mm)', 'drift', 1000],
        ]
      : [
          ['First contact (s)', 'first'],
          ['Pad impulse (N s)', 'impulse'],
          ['Support impulse (N s)', 'support'],
          ['Peak support force (N)', 'peakSupport'],
          ['Peak angle (rad)', 'peakAngle'],
          ['Motor work (J)', 'work'],
          ['At torque limit (s)', 'saturated'],
        ]
  if (t.stop) metrics.push(['Intrusion (mm)', 'overlap', 1000])
  else if (!t.drop && !t.pendulum)
    metrics.push(
      ['Slip onset (s)', 'slip'],
      ['Travel X (mm)', 'dx', 1000],
      ['Travel Z (mm)', 'dz', 1000],
      ['Load yaw (rad)', 'yaw'],
      ['Base X (mm)', 'base', 1000],
    )
  if (t.cancel)
    metrics.push(
      ['Travel after cancellation (mm)', 'afterCancel', 1000],
      ['Impulse after cancellation (N s)', 'remaining'],
    )
  document.querySelector('table')!.innerHTML =
    '<tr><th>Two seconds</th>' +
    runs.map(({ engine }) => '<th>' + engine + ' ' + versions[engine] + '</th>').join('') +
    '</tr>' +
    metrics
      .map(([title, key, scale = 1]) => {
        const cells = runs.map(({ engine, summary }) => {
          const v = summary[key]
          const missing = engine === 'Driven' && ['work', 'saturated'].includes(key)
          return (
            '<td>' + (missing || typeof v !== 'number' ? '—' : (scale * v).toFixed(4)) + '</td>'
          )
        })
        return '<tr><th>' + title + '</th>' + cells.join('') + '</tr>'
      })
      .join('')
}
function refresh() {
  pause()
  t = trials[trial.selectedIndex] ?? custom
  steps = Number(rate.value)
  seek.max = String(ticks * steps)
  runs = solve()
  const { kg, mu } = setup(t)
  const description = t.pendulum
    ? 'Free swing from vertical · 0.35 rad/s'
    : t.drop
      ? `${t.drop * 1000} mm drop · ${t.elastic ? 'elastic' : 'low rebound'}`
      : [
          t.stop ? 'Fixed stop' : kg + ' kg load · μ ' + mu,
          t.mobile ? 'sliding base' : 'fixed base',
          t.offset ? (t.offset * 1000).toFixed(0) + ' mm offset' : 'centre',
          t.cancel
            ? 'cancel at tick ' + t.cancel
            : t.remove
              ? 'remove at tick ' + t.remove
              : '2.4 N m limit',
        ].join(' · ')
  document.querySelector('#description')!.textContent = description
  pair.disabled = !!(t.drop || t.pendulum)
  view.disabled = !!t.pendulum
  document.querySelector('#note')!.textContent =
    (runs.length === 3
      ? 'Driven follows the prescribed path without recoil. '
      : 'The prescribed pad has no independent dynamics for this trial. ') +
    (t.drop
      ? 'Height is measured from the original resting centre. '
      : t.pendulum
        ? 'The side camera looks along the hinge. '
        : 'Grid spacing is 100 mm. ') +
    'Click a trace to seek. Each row shares a scale across engines. Peak shows the largest magnitude for that engine.'
  main.innerHTML = runs
    .map(({ engine, summary: m }) => {
      const result = t.pendulum
        ? m.period.toFixed(4) + ' s period'
        : t.drop
          ? (m.rebound * 1000).toFixed(1) + ' mm rebound'
          : t.stop
            ? (m.overlap * 1000).toFixed(1) + ' mm into stop'
            : (m.dx * 1000).toFixed(1) + ' mm final travel'
      return `<article><div class="line"><h2>${engine}</h2><small class="status ${m.flags.length ? 'warn' : ''}">${m.flags.join(' · ') || result}</small></div>
   <canvas class="scene" aria-label="${engine} simulation"></canvas><div class="line"><b></b><span></span></div>
   ${'<div class="graph"><canvas class="plot"></canvas><div class="cursor"></div></div>'.repeat(2)}</article>`
    })
    .join('')
  measurements()
  charts()
  show(0)
}
let frame = 0
function pause() {
  cancelAnimationFrame(frame)
  playing = false
  play.textContent = 'Play'
}
function advance(now: number) {
  if (!playing) return
  const index = Math.floor(((now - anchor) * Number(select('speed').value) * hz * steps) / 1000)
  show(index)
  if (index >= ticks * steps) pause()
  else frame = requestAnimationFrame(advance)
}
function resetClock() {
  anchor =
    performance.now() - (Number(seek.value) * 1000) / (Number(select('speed').value) * hz * steps)
}
play.onclick = () => {
  if (playing) return pause()
  if (seek.value === seek.max) show(0)
  playing = true
  play.textContent = 'Pause'
  resetClock()
  frame = requestAnimationFrame(advance)
}
select('speed').onchange = resetClock
trial.onchange = rate.onchange = refresh
pair.onchange = charts
view.onchange = () => show(Number(seek.value))
seek.oninput = () => {
  pause()
  show(Number(seek.value))
}
button('next').onclick = () => {
  pause()
  show(Number(seek.value) + steps)
}
button('back').onclick = () => {
  pause()
  show(Number(seek.value) - steps)
}
window.onresize = () => {
  charts()
  show(Number(seek.value))
}
document.querySelector('form')!.onsubmit = (e) => {
  e.preventDefault()
  custom = {
    name: 'Custom',
    mass: input('kg').valueAsNumber,
    friction: input('mu').valueAsNumber,
    offset: input('offset').valueAsNumber / 1000,
    mobile: input('mobile').checked,
  }
  trial.selectedIndex = trials.length
  refresh()
}
button('csv').onclick = () => {
  const header = [
    'engine',
    'version',
    'trial',
    'Hz',
    'kg',
    'friction',
    'offset',
    'mobile',
    ...Object.keys(runs[0].rows[0]).flatMap((k) =>
      k === 'rotation' ? ['qx', 'qy', 'qz', 'qw'] : k,
    ),
  ]
  const cfg = setup(t)
  const data = runs.flatMap(({ engine, rows }) =>
    rows.map((s) =>
      [
        engine,
        versions[engine],
        t.name,
        hz * steps,
        cfg.kg,
        cfg.mu,
        t.offset ?? 0,
        !!t.mobile,
        ...Object.values(s).flat(),
      ].join(','),
    ),
  )
  const a = document.createElement('a')
  a.href = URL.createObjectURL(
    new Blob([[header.join(','), ...data].join('\n')], { type: 'text/csv' }),
  )
  a.download = t.name + '-' + hz * steps + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
refresh()
Object.assign(window, { bench: { results: () => runs.map((r) => r.summary), show } })
document.body.dataset.ready = 'true'
