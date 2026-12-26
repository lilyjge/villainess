import { clamp } from '../core/plan.ts'
import type { Body, Gaze, Spawn } from './types.ts'

// Gaze is the line of sight. Neck aim is the slower contribution of the
// head in body space, before a deliberate nod, bow or hand adjustment.
// Store it at the world rate so sampling or seeking cannot change a pose.
const horizontal = 0.36
const vertical = 0.32

function settled(yaw: number, walking: number) {
  const share = 0.14 + 0.12 * walking
  const eyes = clamp(share * yaw + clamp(0.34 * yaw, -0.065, 0.065), -0.29, 0.29)
  return yaw - eyes
}

export function atRest(person: Pick<Spawn, 'gaze'>): Gaze {
  const { yaw, pitch } = person.gaze ?? { yaw: 0, pitch: 0 }
  return {
    yaw: settled(yaw, 0),
    pitch: pitch - clamp(0.24 * pitch, -vertical, vertical),
  }
}

export function validAim(p: Body) {
  return (
    !!p.neck &&
    Number.isFinite(p.neck.yaw) &&
    Math.abs(p.gaze.yaw - p.neck.yaw) <= horizontal + 1e-6 &&
    Number.isFinite(p.neck.pitch) &&
    Math.abs(p.gaze.pitch - p.neck.pitch) <= vertical + 1e-6
  )
}

export function followGaze(p: Body) {
  const {
    neck,
    gaze: { yaw, pitch },
  } = p
  if (!neck) return
  // Let the eyes take more of a brief glance while walking. They come
  // back toward centre as the head catches up. Do not overshoot the aim.
  const k = p.fixation?.motion ? 0.23 : 0.165
  neck.yaw = clamp(
    neck.yaw + k * (settled(yaw, p.motion) - neck.yaw),
    yaw - horizontal,
    yaw + horizontal,
  )
  neck.pitch = clamp(
    neck.pitch + 0.205 * (0.76 * pitch - neck.pitch),
    pitch - vertical,
    pitch + vertical,
  )
}
