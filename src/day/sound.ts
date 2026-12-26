// An optional monitor on one resident's acoustic path. No clip library,
// soundtrack or speech synthesis. Each transient begins at world contact.
import { clamp } from '../core/plan.ts'
import { hz, type Body, type Event, type State } from '../world/types.ts'
import { transmitted, type Noise } from '../world/acoustics.ts'

export type Pulse = {
  tick: number
  sound: Noise['sound']
  level: number
  pan: number
  barrier: number
  range: number
  behind: number
  brightness: number
  drive: number
}

export function listen(
  s: State,
  p: Body,
  e: Noise,
  events: readonly Event[] = [],
): Pulse | undefined {
  const path = transmitted(s, p, e)
  if (!path) return
  const { range, level, barrier, bearing } = path
  let brightness = 1,
    drive = 1
  if (e.sound === 'step') {
    const walker = s.people.find((q) => q.id === e.actor)
    if (walker) {
      const v = walker.velocity
      const speed = v ? Math.hypot(v.x, v.z) : walker.motion
      drive = clamp(0.43 + 0.56 * speed, 0.36, 1.3)
    }
  } else if (e.sound === 'knock') {
    for (let j = events.length - 1; j >= 0 && events[j].tick === e.tick; j--) {
      const hit = events[j]
      if (
        hit.kind !== 'impact' ||
        hit.actor !== e.actor ||
        Math.hypot(hit.at.x - e.at.x, hit.at.y - e.at.y, hit.at.z - e.at.z) > 0.08
      )
        continue
      const body = s.items.find((i) => i.id === hit.item)
      if (!body) continue
      brightness = clamp((0.32 / body.kg) ** 0.21, 0.63, 1.68)
      drive = clamp(Math.sqrt(hit.impulse / body.kg) * 0.66, 0.4, 1.3)
      break
    }
  }
  // Positive yaw is to the left in the simulator. Include one's own
  // footsteps here, centred under the listener, like the felt steps.
  const own = e.actor === p.id && e.sound === 'step'
  return {
    tick: e.tick,
    sound: e.sound,
    range,
    brightness,
    drive,
    level,
    barrier,
    pan: own ? 0 : -Math.sin(bearing),
    behind: own ? 0 : Math.max(0, -Math.cos(bearing)),
  }
}

export const rate = 24000
const tau = 2 * Math.PI
export const delay = (p: Pulse) => p.range / 343

// Short, heavily damped responses to impulses and friction. These are
// approximate surface behaviours, independent of a particular object.
export function render(p: Pulse) {
  let seed = (Math.imul((p.tick | 0) + 171, 0x45d9f3b) ^ 0xa511e9b3) >>> 0
  const noise = () => {
    seed ^= seed << 13
    seed ^= seed >>> 17
    seed ^= seed << 5
    return (seed >>> 0) / 2147483648 - 1
  }
  const step = p.sound === 'step',
    slide = p.sound === 'slide'
  const length = slide ? 0.73 : 0.55
  const n = Math.ceil(rate * length)
  const dry = new Float32Array(n)
  const change = p.brightness * (1 + 0.1 * noise())
  function response(start: number, hz: number, seconds: number, amplitude: number) {
    const w = (tau * hz * change * (1 + 0.09 * noise())) / rate
    const decay = Math.exp(-1 / (seconds * rate))
    const a = 2 * decay * Math.cos(w),
      b = decay * decay
    let current = Math.sin(w) * amplitude,
      previous = 0
    const at = Math.round(rate * start)
    for (let i = at; i < n; i++) {
      dry[i] += current * Math.min(1, (i - at) / 19)
      const next = a * current - b * previous
      previous = current
      current = next
    }
  }
  // A short initial contact excites several bands at once. Granular
  // friction and softer secondary contacts broaden and roughen the tail.
  function brush(start: number, duration: number, gain: number, sharpness: number) {
    const at = Math.round(rate * start)
    let band = 0,
      bass = 0,
      pressure = 0.55
    for (let i = 0; i < duration * rate && i + at < n; i++) {
      const phase = i / (duration * rate)
      const next = noise()
      band += sharpness * (next - band)
      bass += 0.062 * (band - bass)
      pressure += 0.035 * (1 + noise() * 3.5 - pressure)
      dry[i + at] +=
        (band - 0.68 * bass) *
        gain *
        pressure *
        Math.min(1, i / 20) *
        Math.exp(-4 * phase) *
        (1 - phase)
    }
  }

  if (step) {
    const fall = (0.062 + 0.018 * noise()) / p.drive
    const weight = 0.77 + 0.16 * noise()
    response(0, 77, 0.018, 0.51 * weight)
    response(0.002, 152, 0.013, 0.25)
    response(0, 336, 0.004, 0.25)
    response(0.001, 847, 0.005, 0.17)
    brush(0, 0.057, 0.74 * weight, 0.44)
    brush(0.008, 0.19, 0.14, 0.63)
    brush(fall, 0.064, 0.34, 0.49)
    response(fall, 91, 0.013, 0.18)
    response(fall + 0.002, 556, 0.006, 0.13)
    for (let i = 0; i < 8; i++) brush((1 + noise()) * 0.061, 0.01, 0.076, 0.85)
  } else if (slide) {
    response(0, 178, 0.017, 0.22)
    for (let i = 0; i < 56; i++) {
      const t = (i + 0.5 * noise()) / 56
      brush(0.004 + 0.31 * t, 0.066, 0.34 * Math.sin(Math.PI * t), 0.28)
    }
    brush(0.318, 0.069, 0.62, 0.47)
    response(0.326, 174, 0.016, 0.31)
    response(0.327, 354, 0.01, 0.21)
  } else {
    const hard = p.drive
    response(0, 161, 0.009, 0.28)
    response(0, 389, 0.006, 0.23)
    response(0.0009, 968, 0.008, 0.24)
    response(0, 1876, 0.003, 0.32)
    response(0, 3621, 0.006, 0.165)
    brush(0, 0.035, 1.28, 0.42 + hard * 0.29)
    brush(0.003, 0.073, 0.46, 0.4)
    for (let i = 0; i < 4; i++) {
      const start = (0.009 + i * 0.013) * (1 + noise() * 0.27)
      const a = 0.62 * Math.exp(-i)
      brush(start, 0.019, a, 0.79)
      response(start, 1283, 0.005, a * 0.42)
    }
  }

  // Short, damped reflections soften the dry transient. This is a
  // diffuse tail, separate from the direct visibility and audibility test.
  const wet = new Float32Array(n)
  for (const d of [241, 491, 647, 773, 1031, 1279]) {
    const path = new Float32Array(d)
    let l = 0
    const feedback = Math.exp(-d / (rate * 0.067))
    for (let j = d; j < n; j++) {
      l += 0.38 * (dry[j - d] + path[j % d] * feedback - l)
      path[j % d] = l
      wet[j] += l * 0.145
    }
  }
  for (let j = 0; j < n; j++) dry[j] = Math.tanh(dry[j] + wet[j])
  // Compress the level range for headphones. Obstruction and off-axis
  // listening attenuate high frequencies. Delay the far ear slightly.
  const gain = Math.min(0.44, Math.sqrt(p.drive) * 0.119 * 10 ** ((p.level - 37) / 35))
  const stereo = [new Float32Array(n), new Float32Array(n)] as const
  for (const [channel, out] of stereo.entries()) {
    const side = channel === 0 ? -p.pan : p.pan
    const depth = Math.max(0, -side)
    const volume = gain * Math.sqrt(0.5 + 0.38 * side)
    const cutoff = clamp(
      8240 * Math.exp(-p.barrier / 18 - 0.71 * p.behind - 0.98 * depth - p.range / 96),
      480,
      9500,
    )
    const k = 1 - Math.exp((-tau * cutoff) / rate)
    const offset = Math.round(rate * 0.0006 * depth)
    let filtered = 0
    for (let j = offset; j < n; j++) {
      filtered += k * (dry[j - offset] - filtered)
      out[j] = volume * filtered * Math.min(1, (n - j - 1) / 240)
    }
  }
  return stereo
}

export class Monitor {
  private context?: AudioContext
  private bus?: DynamicsCompressorNode
  private active = new Set<AudioBufferSourceNode>()
  private enabled = false
  get on() {
    return this.enabled
  }
  async toggle() {
    if (this.enabled) {
      this.enabled = false
      this.flush()
      return
    }
    const context = (this.context ??= new AudioContext({ latencyHint: 'interactive' }))
    if (!this.bus) {
      this.bus = context.createDynamicsCompressor()
      this.bus.threshold.value = -16
      this.bus.ratio.value = 5
      this.bus.attack.value = 0.002
      this.bus.release.value = 0.12
      this.bus.connect(context.destination)
    }
    await context.resume()
    this.enabled = context.state === 'running'
  }
  flush() {
    for (const source of this.active) source.stop()
    this.active.clear()
  }
  sample(s: State, seat: number, events: Event[], offset: number, speed: number) {
    const context = this.context
    if (!this.enabled || !context || !this.bus || context.state !== 'running') return
    for (let i = events.length - 1; i >= 0 && events[i].tick === s.tick; i--) {
      const e = events[i]
      if (e.kind !== 'noise') continue
      const cue = listen(s, s.people[seat], e, events)
      if (!cue || this.active.size >= 20) continue
      const channels = render(cue)
      const buffer = context.createBuffer(2, channels[0].length, rate)
      for (let j = 0; j < 2; j++) buffer.getChannelData(j).set(channels[j])
      const source = context.createBufferSource()
      source.buffer = buffer
      source.connect(this.bus)
      this.active.add(source)
      source.onended = () => {
        this.active.delete(source)
        source.disconnect()
      }
      source.start(context.currentTime + (offset / hz + delay(cue)) / speed)
    }
  }
}
