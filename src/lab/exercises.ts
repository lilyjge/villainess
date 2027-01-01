// Optional range checks for the viewer. They expand to ordinary finite
// joint requests and have no access to targets, scenery or solver state.
import { angles, fistFingers, fistThumb, opposition } from '../content/anatomy.ts'
import { rad } from '../physical/human/segments.ts'
import type { Axis, Side } from '../physical/schema.ts'
import type { Request } from '../physical/skills.ts'
import type { PhysicalWorld } from '../physical/world.ts'
export type Region = NonNullable<Axis['region']>
export type Detail = 'Front' | 'Reverse' | 'Side'
export const handRegions: Region[] = ['Wrist', 'Palm', 'Thumb', 'Index', 'Middle', 'Ring', 'Little']

export type Move = { order: Request; delay: number }
export const hold = 36000
export const aim = (joint: string, value: number, delay = 0, fade = 25): Move => ({
  order: { kind: 'joint', joint, value, mode: 'position', duration: hold, fade },
  delay,
})
export const release = (joint: string): Move => ({
  order: { kind: 'joint', joint, mode: 'effort', value: 0, duration: hold },
  delay: 0,
})
type Example = {
  relaxed?: boolean
  label: string
  region: Region
  angle?: Detail
  local?: Record<string, number>
  central?: Record<string, number>
  both?: boolean
  thumbDelay?: number
  clear?: Region[]
}
const arm: Region[] = ['Shoulder', 'Arm']
const spread = {
  indexSpread: 15,
  middleSpread: 3,
  ringSpread: -7,
  littleSpread: -17,
  thumbBase: -12,
  thumbLift: 12,
}
const straight = Object.fromEntries(
  ['index', 'middle', 'ring', 'little'].flatMap((n) => [
    [n, 0],
    [n + 'PIP', 0],
    [n + 'Tip', 0],
  ]),
)
export const exercises: Example[] = [
  { label: 'Thumb to index', region: 'Thumb', local: opposition.Index },
  ...[0, -60, 60].map((wrist, i): Example => ({
    label: ['Relax fingers', 'Extend · fingers free', 'Flex · fingers free'][i],
    region: 'Wrist',
    angle: wrist ? 'Side' : 'Front',
    local: { wrist, elbow: 82, spread: 19 },
    relaxed: true,
    clear: [...handRegions, ...arm],
  })),
  { label: 'Thumb to middle', region: 'Middle', local: opposition.Middle },
  { label: 'Thumb to ring', region: 'Ring', local: opposition.Ring },
  { label: 'Thumb to little', region: 'Little', local: opposition.Little },
  { label: 'Open & spread', region: 'Palm', local: { ...spread, ...straight } },
  {
    label: 'Curl, then fold thumb',
    region: 'Palm',
    local: { ...fistFingers, ...fistThumb },
    thumbDelay: 16,
  },
  { label: 'Curl together', region: 'Palm', local: { ...fistFingers, ...fistThumb } },
  {
    label: 'Wrist flexion',
    region: 'Wrist',
    angle: 'Side',
    local: { wrist: 67, elbow: 60, spread: 18 },
    clear: [...handRegions, ...arm],
  },
  {
    label: 'Wrist extension',
    region: 'Wrist',
    angle: 'Side',
    local: { wrist: -60, elbow: 60, spread: 18 },
    clear: [...handRegions, ...arm],
  },
  { label: 'Radial deviation', region: 'Wrist', angle: 'Reverse', local: { deviate: 20 } },
  { label: 'Ulnar deviation', region: 'Wrist', angle: 'Reverse', local: { deviate: -36 } },
  {
    label: 'Bend elbow & pronate',
    region: 'Arm',
    angle: 'Side',
    local: { elbow: 98, pronate: 72, shoulder: 11 },
    clear: arm,
  },
  {
    label: 'Raise both arms',
    region: 'Shoulder',
    local: { spread: 100, shoulder: 0, scapula: 37, shrug: 18, twist: -41, elbow: 6 },
    both: true,
    clear: arm,
  },
  {
    label: 'Turn head & eyes',
    region: 'Neck',
    central: { look: 23, atlas: 13, eyeYaw: 16, pitch: 9 },
    clear: ['Neck', 'Eyes'],
  },
  { label: 'Rotate trunk', region: 'Trunk', central: { twist: 23, lumbarTurn: 6 } },
  {
    label: 'Bend knees',
    region: 'Knee',
    angle: 'Side',
    both: true,
    local: { hip: 19, knee: 33, ankle: -14 },
    central: { bend: 3, chestBend: 0.84 },
    clear: ['Hip', 'Knee', 'Ankle', 'Foot', 'Trunk'],
  },
  { label: 'Lift individual toes', region: 'Foot', local: { hallux: -43, third: -30 } },
]
export function sample(w: PhysicalWorld, actor: number, side: Side, ex: Example): Move[] {
  const targets: Record<string, number> = angles(ex.local ?? {}, ex.both ? 'both' : side)
  for (const [joint, value] of Object.entries(ex.central ?? {})) targets[joint] = value * rad
  const group = ex.clear ?? (handRegions.includes(ex.region) ? handRegions : [ex.region])
  // Send rest commands only for previously edited axes in this chain.
  const active = new Set(w.active(actor).flatMap((c) => (c.kind === 'joint' ? [c.joint] : [])))
  const moves: Move[] = []
  for (const a of w.rigs[actor].axes) {
    if (!group.includes(a.region!)) continue
    if (!ex.both && a.name.endsWith(side === 'L' ? '_R' : '_L')) continue
    if (ex.relaxed && a.region !== 'Wrist' && handRegions.includes(a.region!)) {
      moves.push(release(a.name))
    } else if (active.has(a.name)) targets[a.name] ??= a.rest
  }
  for (const [name, angle] of Object.entries(targets))
    moves.push(aim(name, angle, name.startsWith('thumb') ? ex.thumbDelay : 0, ex.relaxed ? 52 : 42))
  return moves
}
