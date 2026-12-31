import { impulse } from '../world/rigid.ts'
import type { Item, Setup } from '../world/types.ts'
import { gallery, outerCourt } from './storage.ts'
import { stone } from './reach.ts'
import { palaceShell } from './shell.ts'

export function palace(): Setup {
  const loose: Item = { ...stone, location: { at: { x: 0.91, y: 1.46, z: 3.43 } } }
  impulse(loose, { x: 0, y: 0, z: 0 })
  return {
    ...palaceShell(),
    items: [
      { ...gallery.object, location: { at: { x: 1.28, y: 1.015, z: 3.54 } } },
      { ...outerCourt.object, location: { at: { x: -4.67, y: 1.015, z: -3.73 } } },
      loose,
    ],
    people: [{ id: 'resident', x: 1.157, z: 3.96, yaw: Math.PI, gaze: { yaw: 0, pitch: 0.8 } }],
  }
}
