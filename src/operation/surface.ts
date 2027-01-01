import type { UV } from '../perception/projection.ts'

// Remember the appearance of the proposed landing point before reaching.
// The desk may still be visible a little to either side if an arm has
// crossed the ray. This is only a colour cue, never a read of scene depth.
export type Picture = { width: number; height: number; rgba: Uint8ClampedArray }
function colour(p: Picture, x: number, y: number) {
  const i = 4 * (y * p.width + x)
  const { rgba } = p
  const light = rgba[i] + rgba[i + 1] + rgba[i + 2]
  if (light < 36) return
  return [rgba[i] / light, rgba[i + 1] / light, rgba[i + 2] / light]
}

export function clearPoint(before: Picture, now: Picture, uv: UV): UV | undefined {
  const { width, height } = now
  if (before.width !== width || before.height !== height) return
  const x = Math.floor(uv[0] * width),
    y = Math.floor(uv[1] * height)
  const radius = Math.max(1, Math.round(width * 0.025))
  if (y < radius || y >= height - radius || x < 0 || x >= width) return
  const sample = colour(before, x, y)
  if (!sample) return
  const matches = (a: number, b: number) => {
    const c = colour(now, a, b)
    return !!c && c.every((v, i) => Math.abs(v - sample[i]) < 0.085)
  }
  // Check the centre and a neighbourhood, to avoid hitting narrow gaps
  // between fingers. If the area is hidden, decline to issue a release.
  for (let delta = 0; delta <= width * 0.2; delta++) {
    for (const candidate of delta ? [x - delta, x + delta] : [x]) {
      if (candidate < radius || candidate >= width - radius || !matches(candidate, y)) continue
      let count = 0
      for (let i = -2; i <= 2; i++)
        for (let j = -2; j <= 2; j++)
          if (matches(candidate + Math.round((i * radius) / 2), y + Math.round((j * radius) / 2)))
            count++
      if (count >= 23) return delta ? [(candidate + 0.5) / width, uv[1]] : uv
    }
  }
}
