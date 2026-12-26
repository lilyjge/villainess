// Displacement and its time derivative. SI units throughout. Precompute the
// exact transition over one interval of piecewise constant forcing for
// x'' + 2 ζ ω x' + ω² x = drive. No dependency on frame rate or renderer.
export type Oscillation = [number, number]
export function oscillator(omega: number, dampingRatio: number, dt: number) {
  if (
    ![omega, dampingRatio, dt].every(Number.isFinite) ||
    omega <= 0 ||
    dampingRatio < 0 ||
    dampingRatio > 1 ||
    dt <= 0
  )
    throw Error('Invalid oscillator')
  const k = omega ** 2
  const decay = dampingRatio * omega
  const frequency = Math.sqrt(k - decay ** 2)
  const amplitude = Math.exp(-decay * dt)
  const cosine = amplitude * Math.cos(frequency * dt)
  const step = amplitude * (frequency ? Math.sin(frequency * dt) / frequency : dt)
  const a = cosine + decay * step,
    b = step,
    c = -k * step,
    d = cosine - decay * step
  return (q: Oscillation, drive: number) => {
    const origin = drive / k
    const x = q[0] - origin,
      v = q[1]
    q[0] = origin + a * x + b * v
    q[1] = c * x + d * v
  }
}
