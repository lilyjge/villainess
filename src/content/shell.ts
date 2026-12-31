// Physical layout from the day viewer, independent of its cast and routes.
import { hall } from '../core/plan.ts'
import type { Room } from '../world/types.ts'
import { doorway } from './doorway.ts'
import { depth, furnishHalls, type Pavilion } from './pavilion.ts'

const north: Pavilion = { x: 0, z: -16.12, bays: 5, facing: 'south' }

export function palaceShell(): Room {
  const table = (x: number, z: number) => ({ x, z, y: 0, width: 1.12, height: 1.015, depth: 0.4 })
  const room: Room = {
    westRooms: 'screens',
    joinery: true,
    courtBounds: { ...hall.bounds, far: north.z - depth },
    dynamics: true,
    momentum: true,
    planted: true,
    pivots: true,
    inertia: true,
    lowReach: true,
    leanReach: true,
    gatherSleeves: true,
    followHand: true,
    interoception: true,
    eyeHead: true,
    carryLoads: true,
    loadDynamics: 'impacts',
    tables: [table(1.28, 3.42), table(-4.75, 1.9), table(-4.67, -3.85)],
    panels: [],
    cases: [],
    items: [],
  }
  for (const z of [-4.8, 0.7]) {
    room.panels.push(
      { x: -4.46, z, y: 0, width: 3.66, height: 3.42, depth: 0.16, loss: 35, finish: 'plaster' },
      ...doorway({
        x: -2.65,
        z: z + 2.75,
        facing: 'east',
        span: 5.5,
        opening: 1.6,
        height: 3.42,
        loss: 30,
      }).panels,
    )
    for (const offset of [-1.4, 0, 1.4])
      room.panels.push({
        x: -6.15,
        y: 0,
        z: z + 2.75 + offset,
        width: 0.09,
        depth: 1.37,
        height: 2.76,
        finish: offset === 0 ? 'silk' : 'lattice',
        loss: 7,
      })
  }
  for (const side of [-1, 1]) room.tables.push(table(2.75 * side, north.z - 4.02))
  return furnishHalls(room, [north])
}
