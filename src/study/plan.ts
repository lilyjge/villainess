// Art-study marks for the optional eight-clip export and original regression tests.
import { hall as building, architecture, rect, navigation } from '../core/plan.ts'
export * from '../core/plan.ts'
export const hall = {
  ...building,
  screen: { x: -1.38, z: 0.45, width: 1.5, height: 1.96 },
  stand: { x: 1.6, z: 0.44, width: 0.69, depth: 0.5, height: 0.82 },
  start: { x: 0, z: 1.19 },
} as const
export const hook = { x: hall.stand.x, y: 1.137, z: hall.stand.z + 0.115 }
export const atStand = { x: hook.x - 0.244, z: hook.z + 0.48 }
const { screen, stand } = hall
export const barriers = {
  ...architecture,
  screen: rect(screen.x, screen.z, screen.width, 0.48),
  stand: rect(stand.x, stand.z, stand.width, stand.depth),
}
export const { walkable, clearPath, route } = navigation(Object.values(barriers))
