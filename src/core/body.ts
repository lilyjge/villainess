// The skeleton, muscle targets and cloth are specified once in the
// artist's bind space. Distances in the room, props, viewpoints and
// contacts remain in metres. No shape change alters the room's units.
export type Build = { bodyScale?: number }
export const eyeLevel = 1.596
export const minScale = 0.9,
  maxScale = 1.1
export function validScale(n: number) {
  return Number.isFinite(n) && n >= minScale && n <= maxScale
}
export const scaleOf = (p: Build) => p.bodyScale ?? 1
export const measured = (p: Build, length: number) => length * scaleOf(p)
