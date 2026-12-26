// Snapshot optional senses at exposure. A later read can reuse this value
// even after the projection has expired. No lookup by object or world point.
import { Vector3 } from 'three'
import { durations, hz } from '../core/gait.ts'
import { held } from '../world/geometry.ts'
import { exchangeTicks, type Body, type State, type XYZ } from '../world/types.ts'
import type { Eyes } from '../perception/eyes.ts'

const cm = (m: number) => Math.round(m * 100)
function relative(p: Body, x: number, z: number) {
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw)
  return [cm(c * x - s * z), cm(s * x + c * z)]
}
function local(p: Body, at: XYZ) {
  const [left, forward] = relative(p, at.x - p.x, at.z - p.z)
  return [left, cm(at.y), forward]
}

function progress(p: Body, tick: number) {
  const a = p.active
  if (!a) return null
  const c = a.command
  const duration =
    'ticks' in c
      ? c.ticks
      : 'at' in c
        ? exchangeTicks * (c.action === 'offer' ? 2 : 1)
        : c.action === 'bow'
          ? durations.bow * hz
          : 0
  const age = tick - a.start
  return {
    elapsedTicks: age,
    percent: duration ? Math.round((100 * age) / duration) : null,
    // The intended endpoint, never the path planner's hidden waypoints.
    remainingCm: c.action === 'walk' ? cm(Math.hypot(c.to.x - p.x, c.to.z - p.z)) : null,
  }
}

export function feedback(eyes: Eyes, level: 'body' | 'space') {
  let previous: { x: number; z: number; tick: number } | undefined
  return (state: State, p: Body, frame: number) => {
    const tick = state.tick
    if (level === 'body') {
      const rig = eyes.stage.rigs.get(p.id)!
      const hand = (side: 'left' | 'right') => ({
        positionCm: local(p, rig.world(side === 'left' ? 'Grip_L' : 'Grip_R', new Vector3())),
        gripping: !!held(state, p, side),
      })
      const velocity =
        previous && tick > previous.tick
          ? relative(
              p,
              (hz * (p.x - previous.x)) / (tick - previous.tick),
              (hz * (p.z - previous.z)) / (tick - previous.tick),
            )
          : null
      previous = { tick, x: p.x, z: p.z }
      return {
        proprioception: {
          tick,
          axes: 'left, height, forward from my feet',
          headCm: local(p, rig.world('Head', new Vector3())),
          chestCm: local(p, rig.world('Chest', new Vector3())),
          left: hand('left'),
          right: hand('right'),
          shoulderReachCm: cm(p.reach),
          gripSpanCm: cm(p.span),
          leftForwardCmPerSecond: velocity,
          progress: progress(p, tick),
        },
      }
    }
    // Regular lattice, independent of scene content. Values are coarse
    // eye distances in cm, and signed offsets from the observer at exposure.
    const uv = Array.from({ length: 7 }, (_, i) => (i + 1) / 8)
    const surfaces = uv.map((v) =>
      uv.map((u) => {
        const hit = eyes.projections.at(p.id, frame, [u, v])
        if (!hit) return null
        const eye = eyes.camera.position
        const range = Math.hypot(hit.x - eye.x, hit.y - eye.y, hit.z - eye.z)
        return [cm(range), ...local(p, hit)].map((x) => 5 * Math.round(x / 5))
      }),
    )
    return {
      visibleSpace: {
        tick,
        frame,
        uv,
        cells:
          'rows v, columns u. cm at exposure: eye distance, left, height, forward from my feet',
        surfaces,
      },
    }
  }
}
