import type { Setup } from '../world/types.ts'

// A hanging silk panel can mask the speaker's face while leaving the arms visible.
export function greeting(masked: boolean): Setup {
  return {
    people: [
      { id: 'guest', x: 0, z: 1.16, yaw: Math.PI, gaze: { pitch: 0.18, yaw: 0 } },
      { id: 'host', x: 0, z: 0, yaw: 0 },
    ],
    panels: masked
      ? [
          {
            x: 0,
            y: 1.34,
            z: 0.58,
            width: 0.36,
            depth: 0.035,
            height: 0.65,
            loss: 1,
            finish: 'silk',
          },
        ]
      : [],
    items: [],
    cases: [],
    tables: [],
  }
}
