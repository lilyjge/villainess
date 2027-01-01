const $ = (id) => document.getElementById(id)
const data = JSON.parse($('data').textContent)
const lab = (options) => 'Body.html#' + new URLSearchParams(options)
const rates = [720, 1440]
let rate = 720,
  section = 'eyes',
  scenario = 'recorded',
  mode = 'wrist',
  policy = 'update',
  step,
  mark = true
const chosen = { hands: 'sharing', movement: 'passage', materials: 'pour' }
const selected = { sharing: 1 }
let body = 'detailed',
  scale = 0.9,
  axis = 'thumbTip_R'
const names = { joint: 'Individual joints', wrist: 'Wrist target', pixel: 'Pixel target' }
const policies = {
  fixed: 'Fixed approach',
  update: 'Revised approach',
  steady: 'Short strides + retry',
  retry: 'One retry',
  clear: 'Check landing point',
}
const variantsList = ['fixed', 'update', 'steady']
const layouts = ['recorded', 'material', 'orientation', 'furniture', 'unseen', 'reserve']
const scenarios = Object.fromEntries(layouts.map((l, i) => [l, data.rooms[i].slice(10)]))
for (const label of ['open', 'blind'])
  for (const cm of [0, 3, 6]) {
    scenarios[label + cm] = (label === 'open' ? 'In sight' : 'Behind a blind') + ' · ' + cm + ' cm'
  }
const shifted = ['shift3', 'shift6']
for (const key of shifted) scenarios[key] = 'After a miss · ' + key.at(-1) + ' cm'
function make(tag, content, cls, parent) {
  const e = document.createElement(tag)
  if (content !== undefined && content !== null) e.textContent = content
  if (cls) e.className = cls
  if (parent) parent.append(e)
  return e
}
function link(title, href, parent, cls = '') {
  const a = make('a', title, cls, parent)
  a.href = href
  if (href.includes('.html#')) {
    a.target = '_blank'
    a.rel = 'noopener'
  }
  return a
}
function button(parent, text, fn, active) {
  const b = make('button', text, '', parent)
  if (active !== undefined) b.setAttribute('aria-pressed', String(active))
  b.onclick = fn
  return b
}
function options(parent, id, title, choices, selected, change) {
  const label = make('label', title, '', parent)
  const menu = make('select', null, '', label)
  menu.id = id
  for (const [key, value] of Object.entries(choices)) menu.add(new Option(value, key))
  menu.value = String(selected)
  menu.onchange = () => {
    change(menu.value)
    render()
    $(id)?.focus({ preventScroll: true })
  }
}
function paragraph(parent, text) {
  return make('p', text, '', parent)
}
function table(parent, columns, rows = []) {
  const t = make('table', null, '', make('div', null, 'scroll', parent))
  const head = t.createTHead().insertRow()
  for (const c of columns) make('th', c, null, head).scope = 'col'
  const b = t.createTBody()
  for (const cells of rows) row(b, cells)
  return b
}
function row(t, items, active) {
  const tr = t.insertRow()
  if (active) tr.className = 'chosen'
  for (const x of items) {
    const td = tr.insertCell()
    if (x instanceof Node) td.append(x)
    else td.textContent = x ?? '—'
  }
  return tr
}
function stats(parent, entries) {
  const dl = make('dl', null, 'stats', parent)
  for (const [label, value] of entries) {
    const cell = make('div', null, '', dl)
    make('dt', label, null, cell)
    make('dd', value, null, cell)
  }
}
function heading(title, note) {
  $('heading').textContent = title
  $('intro').textContent = note
}
function block(title, note) {
  const b = make('section', null, 'block', $('evidence'))
  make('h2', title, null, b)
  if (note) paragraph(b, note)
  return b
}
function plate(parent, src, name, detail) {
  const figure = make('figure', null, 'plate', parent)
  const media = make('div', null, 'media', figure)
  if (src) {
    const img = make('img', null, '', media)
    img.src = src
    img.alt = name + ' · ' + detail
  } else make('span', 'Still pending', 'meta', media)
  const caption = make('figcaption', null, 'caption', figure)
  make('strong', name, null, caption)
  make('span', detail, null, caption)
  return media
}
const number = (n, digits = 1) => n?.toFixed(digits) ?? '—'
function experiment(r) {
  return r.near ? (r.covered ? 'blind' : 'open') + r.cm : r.layout
}
function success(r) {
  return r.near ? r.success : r.transfer
}
function outcome(r) {
  if (success(r)) return r.near ? 'Lifted' : 'Placed'
  if (r.finalHipMm < 400) return 'Fell'
  if (r.lostTick || r.dropTick) return 'Dropped'
  if (!r.near && !r.attempts) return 'Lost sight'
  return r.held ? 'Lift only' : 'Missed'
}
const actions = {
  around: 'Round desk',
  approach: 'Turn in',
  closer: 'Step closer',
  grasp: 'Grasp',
  place: 'Set down',
  miss: 'No hold',
  lost: 'Lost sight',
  withdraw: 'Withdraw',
  obscured: 'No clear spot',
  aim: 'First aim',
  replace: 'Correct aim',
  keep: 'Keep aim',
  hidden: 'No view',
}
function describe(d) {
  const counts = {}
  for (const order of d.orders) counts[order.kind] = (counts[order.kind] ?? 0) + 1
  return (
    Object.entries(counts)
      .map(([key, n]) => n + ' × ' + key)
      .join(' · ') || 'No new commands'
  )
}
function attempts() {
  const retry = shifted.includes(scenario)
  const near = !retry && !layouts.includes(scenario)
  heading(
    retry
      ? 'Can the hand recover from a miss?'
      : near
        ? 'Can a reach follow a moving load?'
        : 'Can the operator move a load across a desk?',
    retry
      ? 'The hand starts moving before the load shifts. If the fingers close on air, the operator can open them, pull back and aim once more from a new picture.'
      : near
        ? 'The first aim is made before the push. The second decision uses a new eye frame. Compare visible movement with the same push behind a sliding blind.'
        : 'The operator walks around the desk and tries to lift and set down the load. Compare a fixed approach with one that uses the latest eye image to decide how close to stand.',
  )
  const tools = make('div', null, 'tools', $('choices'))
  options(tools, 'scenario', 'Trial', scenarios, scenario, (v) => {
    scenario = v
    step = undefined
    if (policy === 'retry' || policy === 'clear' || (!layouts.includes(v) && policy === 'steady'))
      policy = 'update'
  })
  options(tools, 'mode', 'Arm control', names, mode, (v) => {
    mode = v
    step = undefined
  })
  const trials = data.runs.filter(
    (r) => experiment(r) === scenario && r.rate === rate && r.mode === mode,
  )
  const r = trials.find((r) => r.policy === policy) ?? trials[0]
  if (!r) {
    paragraph($('review'), 'This run is still being measured.')
    return
  }
  const choices = r.decisions
  const reach = choices.findLastIndex((d) => d.action === 'grasp')
  const i = Math.min(choices.length - 1, step ?? (reach >= 0 ? reach : choices.length - 1))
  const d = choices[i]
  const layout = make('div', null, 'layout', $('review'))
  const left = make('div', null, '', layout)
  const media = plate(
    left,
    'control/' + d.eye,
    'Eye · tick ' + d.frame,
    'Read at ' + d.instant + ' · submitted at ' + d.submitted,
  )
  const point = d.landing ?? d.mark?.uv
  if (point) {
    const aim = make('i', null, 'mark', media)
    aim.style.left = 100 * point[0] + '%'
    aim.style.top = 100 * point[1] + '%'
    aim.hidden = !mark
    button(media, mark ? 'Hide cue' : 'Mark cue', () => {
      mark = !mark
      render()
    })
  }
  const steps = make('div', null, 'steps', left)
  for (const [j, decision] of choices.entries()) {
    const b = button(
      steps,
      actions[decision.action],
      () => {
        step = j
        render()
      },
      i === j,
    )
    make('small', 'Tick ' + decision.instant, null, b)
  }
  const cap = make('p', describe(d), 'meta', left)
  if (d.orders.length) cap.append(' · starts at tick ' + d.launch)
  if (point && mark)
    cap.append(d.landing ? ' · ring marks the placement pixel' : ' · ring marks the colour sample')
  const panel = make('section', null, 'panel', layout)
  make('span', 'Physical outcome', 'label', panel)
  make('h2', scenarios[scenario], null, panel)
  const t = table(panel, ['Operator', 'Result', 'Duration'])
  for (const trial of trials) {
    const status = make('span', outcome(trial), success(trial) ? 'win' : 'loss')
    const b = button(
      null,
      policies[trial.policy],
      () => {
        policy = trial.policy
        step =
          retry && mode === 'pixel'
            ? trial.decisions.findIndex((e) => e.action === 'place')
            : undefined
        if (step === -1) step = undefined
        render()
      },
      r === trial,
    )
    row(t, [b, status, number(trial.finish / 60) + ' s'], r === trial)
  }
  stats(
    panel,
    near
      ? [
          ['Shift', r.shiftMm + ' mm'],
          ['Peak rise', Math.max(0, r.peakMm) + ' mm'],
          ['Held at end', r.sustained + '/30 ticks'],
        ]
      : [
          ['Peak rise', r.peakMm === undefined ? '—' : r.peakMm + ' mm'],
          ['Moved across', r.movedMm === undefined ? '—' : r.movedMm + ' mm'],
          ['Retries', r.retries],
        ],
  )
  paragraph(
    panel,
    near
      ? (r.comparison.firstVisual
          ? 'The first changed pixels arrived at tick ' + r.comparison.firstVisual + '. '
          : 'All 80 inputs matched the stationary case with the same screen timing. ') +
          (d.action === 'replace'
            ? 'This decision replaces the old motor requests.'
            : 'The hand gets no automatic tracking.')
      : retry
        ? r.held
          ? 'The second grasp lifted the load. ' +
            (r.transfer
              ? 'The release left it resting on the desk.'
              : r.lostTick
                ? 'It fell before the placement was complete.'
                : 'The placement fell short of the transfer criteria.')
          : 'The second grasp also missed. No further reach is queued.'
        : r.finalHipMm < 400
          ? 'The operator lost balance and sight of the load before attempting the grasp.'
          : r.policy === 'fixed'
            ? 'This walk stops after turning toward the desk. It makes one reach from there.'
            : r.policy === 'update'
              ? [
                  'The operator reached without stepping closer.',
                  'The operator stepped closer once before reaching.',
                  'The operator stepped closer twice before reaching.',
                ][r.corrections]
              : 'Four shorter walks replace three long ones. The aim moves slightly past the visible face and a failed grip can be retried once.',
  )
  if (retry && mode === 'pixel')
    paragraph(
      panel,
      'Select either version to compare the landing pixel in the same image. The check looks for the colour seen before the reach. A sleeve covers the original point after the 6 cm shift.',
    )
  const controls = make('div', null, 'actions', panel)
  link(
    'Replay from this view ↗',
    lab({
      recording: r.key,
      tick: d.instant,
      angle:
        near || retry
          ? 'Scene'
          : d.action === 'around'
            ? 'Follow'
            : d.action === 'approach'
              ? 'Overhead'
              : 'Work area',
    }),
    controls,
    'action',
  )
  link(
    'Start at tick 0 ↗',
    lab({ recording: r.key, angle: near || retry ? 'Scene' : 'Follow' }),
    controls,
  )
  link('Recording', 'control/' + r.archive, controls)
  const details = make('details', null, '', panel)
  make('summary', 'Decision and scoring rules', null, details)
  paragraph(
    details,
    'The isolated operator sees personal images, touch, sound, posture and the clock. It looks for the largest patch of a chosen hue. Joint and wrist control estimate depth from a nominal tabletop. Pixel control uses the visible surface captured in that eye frame.',
  )
  paragraph(
    details,
    'The simulator advances eight ticks during each decision. A far-side walk uses a programmed detour, coordinated steps and delayed balance. The operator gets no room name, object coordinates, depth map or spectator score.',
  )
  paragraph(
    details,
    near
      ? 'A hold needs opposing thumb and finger contacts with the load more than 100 mm up in all of the final 30 ticks. The common reference images come from the wrist run before any reach starts.'
      : 'A transfer needs 30 continuous ticks of opposed grip over 100 mm up. The load must move at least 100 mm across, be released and settle on the desk for 30 ticks with less than 5 mm drift. A fall or a push along the desk does not count.',
  )
  const summary = block(
    'Results across layouts',
    retry
      ? 'One retry covers all three arm interfaces. The extra check only runs on pixel control. Choose any row to inspect the run.'
      : 'Each cell counts successful controls out of the three arm interfaces. Choose any row to inspect it at the current rate.',
  )
  const variants = retry ? ['retry', 'clear'] : near ? variantsList.slice(0, 2) : variantsList
  const tab = table(summary, ['Trial', ...variants.map((v) => policies[v])])
  for (const key of Object.keys(scenarios).filter(
    (v) => shifted.includes(v) === retry && (retry || layouts.includes(v) !== near),
  )) {
    const inputs = data.runs.filter((v) => experiment(v) === key && v.rate === rate)
    const choose = button(
      null,
      scenarios[key],
      () => {
        scenario = key
        if (retry) mode = 'pixel'
        step = undefined
        render()
        window.scrollTo(0, 0)
      },
      key === scenario,
    )
    const scores = variants.map((variant) => {
      const set = inputs.filter((v) => v.policy === variant)
      return set.length ? set.filter(success).length + ' / ' + set.length : '—'
    })
    row(tab, [choose, ...scores], scenario === key)
  }
}

const sectionText = {
  hands: [
    'What can the hands and eyes do?',
    'Inspect the contact that carries a load, compare the two sides of a handoff, or follow a movement from the eyes.',
  ],
  movement: [
    'What keeps the body upright?',
    'The hips are free. Balance comes from bounded motors, with an optional feedback delay. Try stopping in a doorway or interrupting a stride.',
  ],
  materials: [
    'What happens on contact?',
    'Change the geometry, strength, conductivity or receiving vessel. These are deliberately small physical models.',
  ],
}
function scene() {
  heading(...sectionText[section])
  const tabs = make('div', null, 'tabs', $('choices'))
  const group = data.groups.find((g) => g.id === chosen[section])
  for (const g of data.groups.filter((g) => g.section === section)) {
    button(
      tabs,
      g.title,
      () => {
        chosen[section] = g.id
        render()
      },
      g === group,
    )
  }
  const i = selected[group.id] ?? 0
  const item = group.items[i]
  const index = rates.indexOf(rate)
  const target = { ...item.setup, tick: item.tick, rate }
  const layout = make('div', null, 'layout', $('review'))
  const left = make('div', null, '', layout)
  plate(
    left,
    data.missing.includes(item.shot) ? null : 'scenes/' + item.shot,
    item.title,
    'Reference · 720 Hz · tick ' + item.tick,
  )
  const panel = make('section', null, 'panel', layout)
  make('span', group.title, 'label', panel)
  make('h2', item.title, null, panel)
  paragraph(panel, group.note)
  const t = table(panel, ['Measure', '720 Hz', '1,440 Hz'])
  for (const [j, label] of group.columns.entries())
    row(t, [label, item.values[0][j], item.values[1][j]])
  const controls = make('div', null, 'actions', panel)
  link('Inspect at ' + rate + ' Hz ↗', lab(target), controls, 'action')
  link('See contacts ↗', lab({ ...target, layer: 'overlay' }), controls)
  link('Start unscripted ↗', lab({ ...target, tick: 0, free: 1, panel: 'operate' }), controls)
  const b = block(
    'Compare at ' + rate + ' Hz',
    'Choose a case below to see its reference view and compare the two rates.',
  )
  const tab = table(b, ['Case', ...group.columns])
  for (const [n, v] of group.items.entries()) {
    const next = button(
      null,
      v.title,
      () => {
        selected[group.id] = n
        render()
        window.scrollTo(0, 0)
      },
      i === n,
    )
    row(tab, [next, ...v.values[index]], i === n)
  }
  const raw =
    { grasp: 'hands', sharing: 'sharing', feedback: 'feedback', passage: 'passage' }[group.id] ??
    'physical'
  link('Raw measurements', raw + '.json', make('div', null, 'actions', b))
}

function motors() {
  heading(
    'Which joints can I drive?',
    'Select an axis to inspect its travel, torque limit and physical links. The test pulses one drive for a single tick on a free body, then cancels it for a full tick.',
  )
  const tools = make('div', null, 'tools', $('choices'))
  options(
    tools,
    'handModel',
    'Body',
    { detailed: '66 axes · five digits', grouped: '38 axes · grouped pads' },
    body,
    (v) => {
      body = v
      if (!data.map[body][axis]) axis = 'elbow_R'
    },
  )
  options(tools, 'stature', 'Stature', { 0.9: '90%', 1.08: '108%' }, scale, (v) => {
    scale = Number(v)
  })
  const set = data.axes.results.find(
    (v) => v.scale === scale && v.name === body && v.baseHz === rate,
  )
  const joints = set.readings
  options(
    tools,
    'joint',
    'Drive',
    Object.fromEntries(joints.map((a) => [a.joint, a.joint])),
    axis,
    (v) => {
      axis = v
    },
  )
  const a = joints.find((j) => j.joint === axis)
  const properties = data.map[body][axis]
  const layout = make('div', null, 'layout', $('review'))
  const left = make('div', null, 'panel', layout)
  make('span', 'Physical link', 'label', left)
  make('h2', properties.parent + ' → ' + properties.child, null, left)
  paragraph(
    left,
    'Positive angular motion follows the right-hand rule around the local axis [' +
      properties.direction.join(', ') +
      ']. The floating pelvis has six additional passive degrees of freedom.',
  )
  stats(left, [
    ['Travel · rad', properties.range.join(' to ')],
    ['Rest · rad', properties.rest],
    ['Torque limit', number(a.limitNm, 3) + ' Nm'],
  ])
  const controls = make('div', null, 'actions', left)
  const study = body === 'detailed' ? 'Free play · full controls' : 'Free play'
  link('Inspect ' + axis + ' ↗', lab({ study, axis, tick: 8, rate, scale }), controls, 'action')
  link('All measurements', 'axes.json', controls)
  const right = make('div', null, 'panel', layout)
  make('span', 'One tick · ' + rate + ' Hz', 'label', right)
  make('h2', axis, null, right)
  const t = table(right, ['Drive', 'Motion · mrad', 'Speed · rad/s', 'Peak · Nm'])
  for (const mode of ['position', 'velocity', 'effort'])
    for (const [i, d] of a[mode].entries()) {
      row(t, [
        (i ? '＋ ' : '− ') + mode,
        number(d.deltaRad * 1000, 2),
        number(d.radPerS, 2),
        number(d.peakNm, 4),
      ])
    }
  paragraph(
    right,
    'Position requests ±0.025 rad and velocity requests ±1 rad/s are capped at 22% of rating. The effort test requests twice the rated torque, capped at 12%.',
  )
  const blockEl = block(
    'All ' + set.joints + ' drives',
    'The current body has a mass of ' +
      number(set.massKg) +
      ' kg. These measurements test control priority and direction over a short response. They cannot validate human strength or comfort.',
  )
  const tab = table(blockEl, [
    'Joint',
    'Parent',
    'Child',
    'Range · rad',
    'Rest · rad',
    'Limit · Nm',
  ])
  for (const j of joints) {
    const x = data.map[body][j.joint]
    row(
      tab,
      [
        button(
          null,
          j.joint,
          () => {
            axis = j.joint
            render()
            window.scrollTo(0, 0)
          },
          j === a,
        ),
        x.parent,
        x.child,
        x.range.join(' to '),
        x.rest,
        number(j.limitNm, 3),
      ],
      j === a,
    )
  }
}

function timing() {
  heading(
    'Can the Mac run this in real time?',
    'Each sample advances five simulated seconds. Every frame contains two simulation ticks. Each person carries a loose load and receives six private images per simulated second.',
  )
  const main = make('div', null, 'panel', $('review'))
  const follow = data.perf.find((r) => r.mode === 'delayed' && r.follow && r.rate === 720)
  if (follow) {
    make('span', 'Detailed body · following one of five · 1080p · 720 Hz', 'label', main)
    make('h2', number(follow.fps) + ' frames per second', null, main)
    const cost = follow.phaseMsPerFrame
    const parts = [
      ['Physics', cost.solver.mean, '#215e52'],
      ['Private eyes', cost.eyes.mean, '#b44c35'],
      ['Other playback', cost.otherPlayback.mean, '#d3a341'],
      ['Draw submission', cost.drawSubmit.mean, '#848d8c'],
    ]
    const stack = make('div', null, 'stack', main)
    const labels = make('div', null, 'legend', main)
    for (const [title, ms, color] of parts) {
      const e = make('span', null, '', stack)
      e.style.flexGrow = String(ms)
      e.style.setProperty('--c', color)
      make('span', title + ' · ' + number(ms, 2) + ' ms', null, labels).style.setProperty(
        '--c',
        color,
      )
    }
    paragraph(
      main,
      'The target is 33.33 ms per frame. These are mean CPU timings before waiting for the next frame. A throughput of 1.00× means the clock kept up with wall time.',
    )
  }
  const tableEl = table(main, [
    'Body / view',
    'People',
    'fps',
    '95th · ms',
    'Sim / wall',
    'Physics · ms/tick',
    'Eye · ms/image',
    'Draws',
    'Images',
  ])
  const modes = { joints: 'Joint', assisted: 'Pelvis aid', delayed: 'Detailed' }
  for (const r of data.perf) {
    row(
      tableEl,
      [
        modes[r.mode] + (r.rate === 480 ? ' 480 Hz' : '') + (r.follow ? ' · follow' : ' · wide'),
        r.n,
        number(r.fps),
        number(r.p95),
        number(r.simPerWall, 2) + '×',
        number(r.solverMsPerTick, 2),
        number(r.eyeMsPerImage, 2),
        r.draws,
        r.images,
      ],
      r === follow,
    )
  }
  paragraph(
    main,
    'The first two modes drive 38 axes with grouped pads. The detailed model drives 66 axes, uses one-tick feedback and includes the slip response. Timing varies with graphics load and power state.',
  )
  const lower = data.perf.find((r) => r.rate === 480 && r.follow)
  if (lower)
    paragraph(
      main,
      'The reference uses a 720 Hz base. Choosing 480 Hz in Setup changes physical integration. At that lower rate, following one of five detailed people averaged ' +
        number(lower.fps) +
        ' fps. Contact and release can change with the rate.',
    )
  if (data.idle && data.profile) {
    const { idle, profile } = data
    paragraph(
      main,
      'A separate paused check recorded ' +
        idle.ticks +
        ' ticks, ' +
        idle.images +
        ' images and ' +
        idle.draws +
        ' draws in ' +
        Math.round(idle.wallMs) +
        ' ms. The physics-only replay took ' +
        number(profile.physicsOnly.msPerTick, 2) +
        ' ms per tick. The repeat matched the world and sensory history.',
    )
  }
  const refs = make('div', null, 'actions', main)
  for (const [key, name] of [
    ['performance', 'Pelvis aid'],
    ['performance-joints', 'Joint balance'],
    ['performance-detailed', 'Detailed'],
  ])
    link(name + ' timings', key + '.json', refs)
  if (lower) link('Detailed at 480 Hz', 'performance-detailed-480.json', refs)
  const b = block(
    'Original comparisons',
    'These are the original 54 scenarios with their original tolerances, including deliberate spills. Each saved trial is restored twice. The rows below list cases with a difference outside tolerance.',
  )
  const cols = [
    'Case',
    ...['flags', 'reference'].map((f, i) => [data.rates, data.reference][i].join(' / ') + ' Hz'),
  ]
  const issues = data.controls.filter((c) => c.flags.length || c.reference?.length)
  table(
    b,
    cols,
    issues.map((c) => [
      link(c.name, lab({ study: c.name }), null),
      c.flags.join(', ') || 'Within limits',
      c.reference?.join(', ') || 'Within limits',
    ]),
  )
  link('See traces and thresholds', 'Review.html', make('div', null, 'actions', b))
}
function render() {
  section = [...document.querySelectorAll('nav a')].some((a) => a.hash === location.hash)
    ? location.hash.slice(1)
    : 'eyes'
  document.querySelectorAll('nav a').forEach((a) => {
    if (a.hash === '#' + section) a.setAttribute('aria-current', 'page')
    else a.removeAttribute('aria-current')
  })
  for (const id of ['choices', 'review', 'evidence']) $(id).replaceChildren()
  $('rateLabel').hidden = section === 'timing'
  if (section === 'eyes') attempts()
  else if (section === 'motors') motors()
  else if (section === 'timing') timing()
  else scene()
}
$('rate').onchange = () => {
  rate = Number($('rate').value)
  step = undefined
  render()
}
$('lab').href = lab({ study: 'Free play · full controls', panel: 'operate', tick: 12 })
$('engine').textContent = 'MuJoCo ' + data.version + ' · 60 ticks per second · local playback'
window.onhashchange = () => {
  render()
  window.scrollTo(0, 0)
}
render()
document.body.dataset.ready = 'true'
