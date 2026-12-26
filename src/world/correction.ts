// Bind a movement to the appropriate clock. Eligibility and physical
// effects belong here. The point controller is independent of anatomy.
import { advanceTarget, propose, validTarget, type Drive } from '../core/motor.ts'
import { contactTick, type Active, type XYZ } from './types.ts'

export const handDrive: Drive = { duration: contactTick, latency: 6, maxStep: 0.014, radius: 0.39 }

export function correctable(a: Active) {
  return !a.order && !a.committed && (a.command.action === 'reach' || a.command.action === 'accept')
}

export function validCorrection(a: Active | null, tick: number) {
  return (
    a?.correction === undefined ||
    (correctable(a) && 'at' in a.command && validTarget(a, a.command.at, tick, handDrive))
  )
}

export function suggest(a: Active, tick: number, at: XYZ) {
  return correctable(a) && 'at' in a.command && propose(a, a.command.at, tick, at, handDrive)
}

export function adjustReach(a: Active, tick: number) {
  if ('at' in a.command) advanceTarget(a, a.command.at, tick, handDrive)
}
