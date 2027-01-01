import { Euler, Quaternion } from 'three'
import { parcelMass } from '../physical/fluid.ts'
import { linkName } from '../physical/cord.ts'
import { reactions } from '../physical/contact.ts'
import type { PhysicalWorld } from '../physical/world.ts'
import { xyz, type Person } from '../physical/schema.ts'
import type { Command } from '../physical/skills.ts'

export const fixed = (n: number, d = 2) => n.toFixed(d)
export const balanceLabel = (p: Person) =>
  ({ assisted: 'Pelvis aid', joints: 'Joints', delayed: 'Delayed', off: 'Off' })[
    p.balance ?? 'assisted'
  ]
export const vector = (v: number[], d = 2) => v.map((n) => fixed(n, d)).join('  ')
const describe = (c: Command) => {
  switch (c.kind) {
    case 'reach':
      return (c.high ? 'High wrist ' : 'Wrist ') + c.side + ' · ' + vector(c.wrist)
    case 'grip':
      return (c.pinch ? 'Pinch ' : 'Grip ') + c.side + ' · ' + fixed(c.strength * 100, 0) + '%'
    case 'step':
      return 'Step · ' + vector([c.left, c.forward, c.turn])
    case 'sit':
      return c.amount ? 'Sit' : 'Rise'
    case 'joint':
      return c.joint + ' · ' + c.mode + ' ' + fixed(c.value)
    case 'off':
      return 'Suspend ' + c.system
    case 'speak':
      return 'Say “' + c.words + '”'
    case 'gaze':
      return 'Look · ' + vector([c.pitch, c.yaw])
  }
}
function make(tag: string, text: string, container: HTMLElement, cls = '') {
  const element = document.createElement(tag)
  element.textContent = text
  element.className = cls
  container.append(element)
  return element
}
function table(root: HTMLElement, labels: string[], rows: string[][]) {
  const t = make('table', '', root)
  for (const [i, row] of [labels, ...rows].entries()) {
    const r = make('tr', '', t)
    for (const cell of row) make(i ? 'td' : 'th', cell, r)
  }
}
export function commands(root: HTMLElement, w: PhysicalWorld, actor: number) {
  root.replaceChildren()
  if (w.loads.length) {
    make('h3', 'External forces', root)
    for (const [index, load] of [...w.loads.entries()].reverse()) {
      const entry = make('div', '', root, 'entry')
      const text = make('div', '', entry)
      make('b', load.body + ' · ' + fixed(Math.hypot(...load.force)) + ' N', text)
      make('span', 'World XYZ  ' + vector(load.force) + ' N', text, 'meta')
      make(
        'span',
        load.point ? 'Local point  ' + vector(load.point, 3) + ' m' : 'Centre of mass',
        text,
        'meta',
      )
      make(
        'span',
        'Ticks ' +
          load.tick +
          '–' +
          (load.tick + load.duration) +
          (load.cancelled === undefined ? '' : ' · cancelled at ' + load.cancelled),
        text,
        'meta',
      )
      if (load.point && load.cancelled === undefined && w.tick < load.tick + load.duration)
        make('button', 'Cancel', entry).dataset.cancelPush = String(index)
    }
  }
  const orders = w.commands.map((c, index) => ({ c, index })).filter(({ c }) => c.actor === actor)
  for (const state of ['Active', 'Scheduled', 'Finished']) {
    const items = orders.filter(({ c }) => {
      const end = Math.min(c.cancelled ?? Infinity, c.at + c.duration)
      return state === (w.tick >= end ? 'Finished' : w.tick < c.at ? 'Scheduled' : 'Active')
    })
    if (!items.length) continue
    make('h3', state, root)
    for (const { c, index } of items.reverse()) {
      const entry = make('div', '', root, 'entry'),
        text = make('div', '', entry)
      make('b', describe(c), text)
      make(
        'span',
        [
          c.source,
          'Ticks ' + c.at + '–' + (c.at + c.duration),
          c.cancelled !== undefined ? 'cancelled at ' + c.cancelled : '',
        ]
          .filter(Boolean)
          .join(' · '),
        text,
        'meta',
      )
      if (state !== 'Finished') make('button', 'Cancel', entry).dataset.cancel = String(index)
    }
  }
  if (!orders.length) make('p', 'No requests yet. Resting posture is active.', root, 'readings')
  if (w.gaps.length) {
    make('h3', 'Unresolved requests', root)
    for (const gap of w.gaps) make('p', gap, root, 'meta')
  }
}
export function inspect(root: HTMLElement, w: PhysicalWorld, i: number, axis: string) {
  const open = new Set(
    Array.from(root.querySelectorAll<HTMLDetailsElement>('details[open]'), (d) => d.dataset.id),
  )
  root.replaceChildren()
  const prefix = 'p' + i + '_',
    r = w.rigs[i],
    d = w.data,
    drive = w.drive(i),
    m = w.model
  const heading = (title: string) => make('h3', title, root)
  const note = (message: string, container = root) => make('p', message, container, 'meta')
  if (w.fixture.stepRule === 'speed')
    note('Earlier recording · step size follows speed alone. Original resets the study defaults.')
  if (!w.spec.noSlip) note('Earlier friction settings · NoSlip off, impedance ratio 5.')
  if (w.fixture.people.some((p) => p.balance !== undefined)) {
    heading('Balance')
    table(
      root,
      ['Body', 'Control', 'Height', 'Tilt', 'Aid'],
      w.rigs.map((rig, actor) => {
        const [x, , z] = w.orientation('p' + actor + '_Hips')
        const tilt = 2 * Math.asin(Math.min(1, Math.hypot(x, z)))
        return [
          String(actor + 1),
          w.drive(actor).balance ? balanceLabel(w.fixture.people[actor]) : 'Off',
          fixed(d.qpos[rig.q + 1]),
          fixed((tilt * 180) / Math.PI, 1) + '°',
          fixed(Math.hypot(...rig.aid), 1),
        ]
      }),
    )
    note('Pelvis height in m, tilt from vertical and external aid in N·m. Pushes are separate.')
  }
  const person = w.fixture.people[i]
  if (person.balance === 'delayed') {
    const sample = w.balanceReading(i)
    note(
      'Balance samples at 60 Hz · delay ' +
        (person.senseDelay ?? 1) +
        ' ticks. The inner joint servos update every solver step.',
    )
    note(
      sample
        ? 'Last signal · tick ' +
            sample.tick +
            ' · support ' +
            (['left foot', 'right foot', 'seat']
              .filter((_, j) => sample.support & (1 << j))
              .join(', ') || 'none') +
            ' · velocity ' +
            vector(sample.speed) +
            ' m/s'
        : 'Waiting for balance signals',
    )
  }
  if (person.tighten) {
    const correcting = Object.values(drive.goals).some((g) => g.source === 'slip correction')
    note(
      correcting ? 'Tightening grip after slip' : 'Slip response ready · opposing contact required',
    )
  }
  heading('Free pelvis')
  const a = new Euler().setFromQuaternion(
    new Quaternion().fromArray(w.orientation(prefix + 'Hips')),
    'YXZ',
  )
  const pos = w.at(prefix + 'Hips')
  note(
    'World → Hips · ' +
      fixed(m.body_subtreemass[r.body]) +
      ' kg total · ' +
      fixed(r.scale, 2) +
      '× stature',
  )
  table(
    root,
    ['Axis', 'Position', 'Speed', 'Aid'],
    ['X', 'Y', 'Z', 'Pitch', 'Yaw', 'Roll'].map((name, k) => [
      name,
      fixed([...pos, a.x, a.y, a.z][k], 3),
      fixed(d.qvel[r.v + k]),
      k < 3 ? '—' : fixed(r.aid[k - 3], 1),
    ]),
  )
  note(
    'Translation in m and m/s. Rotation in rad with local angular velocity in rad/s. The external upright aid (Nm) requires sole or seat contact with a fixed surface.',
  )
  note(
    'Posture ' +
      (drive.goals.bend.source === 'off' ? 'off' : 'on') +
      ' · balance ' +
      (drive.balance ? balanceLabel(w.fixture.people[i]) : 'off') +
      ' · recovery ' +
      (drive.recover ? 'on' : 'off'),
  )
  heading('Contacts & support')
  const name = (g: number) =>
    w.names[m.geom_bodyid[g]] === 'world' ? w.geomNames[g] : w.names[m.geom_bodyid[g]]
  const rows = w.contacts.filter((c) => [name(c.a), name(c.b)].some((n) => n.startsWith(prefix)))
  for (let j = 0; j < (w.fixture.objects?.length ?? 0); j++) {
    const key = 'loose' + j
    const id = w.body(key)
    const forces = reactions(w, j)
    const anchored = w.fixture.objects![j].fixed
    note(
      key +
        ' · ' +
        fixed(m.body_mass[id], 3) +
        ' kg · ' +
        (anchored ? 'fixed' : forces.size ? 'in contact' : 'free'),
    )
    if (!anchored) {
      note('Centre of mass ' + vector(xyz(d.xipos, id), 3) + ' m')
      if (forces.size)
        table(
          root,
          ['Surface', 'Upward N', 'Horizontal N'],
          [...forces].map(([name, [x, y, z]]) => [name, fixed(y), fixed(Math.hypot(x, z))]),
        )
    }
  }
  if (w.liquid) {
    heading('Liquid')
    const { ids, fluid } = w.liquid
    const heights = ids.map((id) => d.xpos[3 * id + 1])
    note(
      ids.length +
        ' samples · ' +
        fixed(parcelMass(fluid) * ids.length * 1000, 1) +
        ' g · spacing ' +
        fixed(1000 * fluid.spacing, 0) +
        ' mm',
    )
    note(
      'Heights ' +
        fixed(Math.min(...heights), 3) +
        ' to ' +
        fixed(Math.max(...heights), 3) +
        ' m. Solids shows individual contact surfaces.',
    )
  }
  if (w.thermal) {
    heading('Contact heating')
    const temps = w.names.flatMap((name, id) => {
      const t = w.thermal?.degrees(id)
      return t === undefined || (name.startsWith('p') && Math.abs(t - 32) < 0.05)
        ? []
        : [[name, fixed(t, 2)]]
    })
    table(root, ['Surface', '°C'], temps)
    note('Surface temperature only. Skin starts at 32 °C. Unchanged skin readings are omitted.')
  }
  if (w.bonds) {
    heading('Seams')
    w.bonds.joints.forEach(({ a, b, limitN }, j) => {
      const { peak, broken } = w.bonds!.state[j]
      note('loose' + a + ' ↔ loose' + b + ' · ' + fixed(peak) + ' N peak · ' + limitN + ' N limit')
      note(
        broken
          ? 'Broken at tick ' + broken.tick + ' · substep ' + broken.step + ' of ' + broken.steps
          : 'Intact',
      )
    })
  }
  if (w.fixture.cords?.length) {
    heading('Flexible supports')
    w.fixture.cords.forEach((c, k) => {
      const first = w.body(linkName(k, 0))
      const last = w.body(linkName(k, c.links - 1))
      const low = xyz(d.xpos, first)[1]
      const high = xyz(d.xpos, last)[1] + (d.xmat[last * 9 + 3] * c.length) / c.links
      note(
        (c.rigid ? 'Rigid' : 'Articulated') +
          ' · ' +
          c.links +
          ' links · ' +
          fixed(c.kg * 1000, 0) +
          ' g',
      )
      note('End heights ' + fixed(low, 3) + ' and ' + fixed(high, 3) + ' m')
    })
  }
  if (rows.length)
    table(
      root,
      ['Surface A', 'Surface B', 'N'],
      rows
        .sort((a, b) => b.force - a.force)
        .slice(0, 12)
        .map((c) => [name(c.a), name(c.b), fixed(c.force, 1)]),
    )
  else note('No measured contact on this body.')
  if (w.impacts.length) {
    heading('Forces during this tick')
    note('Peak normal force in N, overlap in mm and net impulse on B in N·s. World axes XYZ.')
    if (w.pairTimes.length)
      note('Reduced normal contact time for ' + w.pairTimes.length + ' fast surface pairs.')
    for (const hit of [...w.impacts].sort((a, b) => b.peak - a.peak)) {
      const line = document.createElement('details')
      line.dataset.id = 'hit' + hit.a + '/' + hit.b
      line.open = open.has(line.dataset.id)
      root.append(line)
      make('summary', name(hit.a) + ' → ' + name(hit.b) + ' · ' + fixed(hit.peak, 1) + ' N', line)
      note(
        'Peak overlap ' +
          fixed(hit.depth * 1000) +
          ' mm · steps ' +
          (hit.first + 1) +
          '–' +
          (hit.last + 1),
        line,
      )
      note('Impulse ' + vector(hit.impulse, 4), line)
      note('Angular impulse about origin ' + vector(hit.moment, 4) + ' N·m·s', line)
      note('Centre at peak ' + vector(hit.point, 3) + ' m', line)
      const live = w.contacts.find((c) => c.a === hit.a && c.b === hit.b)
      if (live) note('Friction μ ' + fixed(live.mu, 3), line)
      else note('Ended before tick boundary', line)
    }
  }
  if (w.spec.initial.size) {
    heading('Passive mechanisms')
    for (const [name] of w.spec.initial) {
      const id = w.body(name),
        j = m.body_jntadr[id],
        slide = name.startsWith('leaf')
      note(name + ' · world → ' + name + ' · ' + fixed(m.body_mass[id]) + ' kg')
      note(
        'Axis ' +
          vector(xyz(m.jnt_axis, j), 0) +
          ' · 0 to ' +
          fixed(m.jnt_range[2 * j + 1]) +
          ' · rest 0',
      )
      note(
        fixed(w.joint(name), 3) +
          (slide ? ' m · ' : ' rad · ') +
          fixed(d.qvel[m.jnt_dofadr[j]]) +
          (slide ? ' m/s' : ' rad/s'),
      )
    }
  }
  heading('Joint drives')
  note(
    r.axes.length +
      ' axes · ' +
      (person.fingers ? 'five digits per hand' : 'two pads per hand') +
      ' · ' +
      (person.eyes ? 'independent gaze' : 'head gaze'),
  )
  note(
    'Angle and speed in radians. Torque and cap in Nm. Open an axis to see its limits and controller.',
  )
  for (const joint of r.axes) {
    const { name, parent, child, q, v, u, rest, direction, effort, range } = joint,
      g = drive.goals[name]
    const box = document.createElement('details')
    box.dataset.id = name
    box.open = open.has(name)
    root.append(box)
    make(
      'summary',
      name + '   ·   ' + fixed(d.qpos[q]) + '   ·   ' + fixed(d.actuator_force[u], 1) + ' Nm',
      box,
    )
    note(
      parent +
        ' → ' +
        child +
        ' · ' +
        fixed(m.body_mass[w.body(prefix + child)], 3) +
        ' kg · ' +
        (name.startsWith('curl') ? 'four coupled digits' : 'direct'),
      box,
    )
    note('Axis ' + vector(direction, 0) + ' · rest ' + fixed(rest) + ' · ' + vector(range), box)
    note(
      'Speed ' +
        fixed(d.qvel[v]) +
        ' · cap ' +
        fixed(Math.min(g.cap ?? effort, effort)) +
        ' of ' +
        fixed(effort),
      box,
    )
    note(g.source + ' · ' + g.mode + ' ' + fixed(g.value), box)
    make('button', name === axis ? 'Drive this joint' : 'Select joint', box, 'wide').dataset.axis =
      name
  }
}
