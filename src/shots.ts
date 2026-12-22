import { clamp, ease, mix } from './core/plan.ts'
import type { Actor } from './core/actor.ts'
import type { Lens } from './view.ts'

// The review sequence has its own camera track. It only reads actor time and
// position. Orbit, pan, zoom or a view preset release it for the rest of the take.
export function compose(lens: Lens, a: Actor) {
  const t = a.time
  const segment = (start: number, end: number) => ease((t - start) / (end - start))
  if (t < 4.35) {
    const u = segment(0, 4.7)
    lens.direct(mix(3.56, 2.71, u), mix(-0.045, 0.09, u), 0.054, 0, 0.048)
  } else if (t < 8.35) {
    const u = clamp((t - 4.35) / 4)
    lens.direct(2.56, -0.98 + 0.24 * u, 0.069, 0.17, 0.06, 0.22)
  } else if (t < 14.53) {
    // The screen stays in the foreground as the consort approaches it.
    const h = (6.5 - a.z) * 0.499
    lens.direct(h, 0.073, 0.012, -0.1 * clamp((h - 2.64) * 0.55), 0.234 * clamp((h - 2.64) / 2.72))
  } else if (t < 17.72) {
    const u = segment(14.53, 17.86)
    lens.direct(0.808 - 0.08 * u, -0.099 + 0.135 * u, 0.04, -0.044, 0.003)
  } else if (t < 20.15) {
    const u = segment(17.72, 20.15)
    lens.direct(2.71 - 0.26 * u, 0.32 + 0.83 * u, 0.116, 0.27 * (1 - u), 0.043, -0.07)
  } else if (t < 22.27) {
    const u = segment(20.15, 22.27)
    lens.direct(0.86, 1.97 + 0.14 * u, 0.164, 0.145, -0.52, -0.3)
  } else {
    const u = segment(22.27, 26.42)
    lens.direct(
      2.83 - 0.19 * u,
      -0.18 + 0.255 * u,
      0.103 - 0.091 * u,
      -0.17 * (1 - u),
      0.05 * (1 - u),
    )
  }
}
