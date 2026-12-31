// Convert the old room data, keeping its recording and original viewer intact.
import { room } from '../room/setup.ts'
import type { Study } from './physical.ts'
import type { Part } from '../physical/schema.ts'

export type Layout = 'recorded' | 'material' | 'orientation' | 'furniture' | 'unseen'
export function practice(layout: Layout = 'recorded'): Study {
  const [p] = room.people
  const others = layout === 'unseen'
  const pose = { pitch: p.gaze!.pitch }
  const objects = room.items.map((item, i): Part => {
    if (!('at' in item.location)) throw Error('Expected initial support')
    const { x, y, z } = item.location.at,
      { width, height, depth, kg, finish, color } = item
    return {
      at: [x, y + height / 2, z],
      size: [width, height, depth],
      kg,
      finish,
      color,
      shape: i ? 'cylinder' : 'sphere',
    }
  })
  if (layout === 'material') {
    objects[0] = {
      at: [0.16, 1.061, -0.08],
      size: [0.06, 0.082, 0.06],
      shape: 'cylinder',
      kg: 0.24,
      color: objects[0].color,
    }
  }
  const tables = structuredClone(room.tables)
  if (layout === 'furniture' || others) {
    const delta = others ? -0.18 : 0.13
    tables[0].x += delta
    tables[0].z += delta
    tables[0].width = others ? 1.51 : 1.55
    for (const o of objects) {
      o.at[0] += delta
      o.at[2] += delta
    }
  }
  const name = {
    recorded: 'The apple room',
    material: 'The red cylinder',
    orientation: 'Turned start',
    furniture: 'Shifted desk',
    unseen: 'New bay',
  }[layout]
  return {
    camera: { eye: [2.32, 1.65, -1.68], target: [0, 0.82, 1.48] },
    fixture: {
      name,
      gallery: true,
      people: [
        {
          x: p.x,
          z: p.z,
          yaw: p.yaw + (layout === 'orientation' ? 0.28 : others ? -0.12 : 0),
          pose,
        },
      ],
      objects,
      tables,
      panels: structuredClone(room.panels),
    },
    duration: 0,
    note: 'Use the body controls to move around the desk and reach for a loose load.',
    commands: [{ actor: 0, at: 0, kind: 'gaze', ...pose, yaw: 0, duration: 36000 }],
    disturbances: [],
  }
}

// A test rig pushes a free body. A separate screen can slide across the view.
export function moving(hidden = false, move = true): Study {
  const s = practice()
  delete s.camera
  s.fixture = {
    name: hidden ? 'Behind the blind' : move ? 'Moving target' : 'Stationary target',
    people: [{ x: 0, z: 0, pose: { pitch: 0.8 } }],
    tables: [{ x: 0, z: 0.54, y: 0, width: 1.28, depth: 0.54, height: 1.02 }],
    objects: [{ at: [-0.17, 1.056, 0.39], size: [0.062, 0.072, 0.074], color: 0xe81429, kg: 0.15 }],
    leaves: [
      {
        part: { at: [0.63, 1.46, 0.218], size: [0.81, 0.32, 0.02], kg: 1.4, loss: 32 },
        axis: [-1, 0, 0],
        travel: 0.63,
        start: 0,
        drag: 6,
      },
    ],
  }
  s.commands = [{ actor: 0, at: 0, kind: 'gaze', pitch: 0.8, yaw: 0, duration: 3000 }]
  if (move) s.disturbances.push({ body: 'loose0', force: [1.21, 0, 0], duration: 26, tick: 18 })
  if (hidden) s.disturbances.push({ body: 'leaf0', force: [-33, 0, 0], duration: 11, tick: 13 })
  s.note =
    'Pick a pixel immediately. Delay the reach and check which surface the hand tries to reach.'
  return s
}
