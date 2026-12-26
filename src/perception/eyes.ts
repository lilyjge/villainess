import {
  DepthTexture,
  HalfFloatType,
  NeutralToneMapping,
  PCFShadowMap,
  PerspectiveCamera,
  ShaderMaterial,
  UnsignedByteType,
  UnsignedIntType,
  WebGLRenderer,
  WebGLRenderTarget,
  type Object3D,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { Stage } from '../art/stage.ts'
import type { Search } from './orient.ts'
import type { State } from '../world/types.ts'
import type { Vision } from './sensors.ts'
import { rgbPNG } from './png.ts'
import { depthSample } from './calibration.ts'
import type { Field, Pursuit } from './pursuit.ts'
import { Projections } from './projection.ts'

function pass(name: string, texture: unknown, operation: string) {
  return new FullScreenQuad(
    new ShaderMaterial({
      uniforms: { [name]: { value: texture } },
      depthTest: false,
      depthWrite: false,
      vertexShader: `varying vec2 vUv;
      void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`,
      fragmentShader: `varying vec2 vUv;
      uniform sampler2D ${name};
      #include <packing>
      void main(){${operation}
      }`,
    }),
  )
}

// Average patches of the same rendered RGB image. Tiny lighting changes and
// individual flower petals should not look like someone raising an arm.
function luminance(pixels: Uint8Array, w: number, h: number) {
  const samples: number[] = []
  for (let y = 0; y < h; y += 8)
    for (let x = 0; x < w; x += 8) {
      let sum = 0,
        count = 0
      for (let j = y; j < Math.min(y + 8, h); j += 2)
        for (let i = x; i < Math.min(x + 8, w); i += 2) {
          const k = (j * w + i) * 4
          sum += pixels[k] * 0.299 + pixels[k + 1] * 0.587 + pixels[k + 2] * 0.114
          count++
        }
      samples.push(Math.round(sum / count))
    }
  return samples
}

// One detached WebGL context draws all eye cameras. No DOM overlay, orbit lens,
// spectator layers, post-process blur or truth labels enter this scene.
export class Eyes {
  encoding: 'canvas' | 'rgb' = 'canvas'
  readonly projections = new Projections()
  readonly stage: Stage
  readonly camera: PerspectiveCamera
  readonly renderer: WebGLRenderer
  private target: WebGLRenderTarget
  private packed: WebGLRenderTarget
  private display: FullScreenQuad
  private pack: FullScreenQuad
  private readonly sampleAt?: { x: number; y: number }
  private pixels: Uint8Array
  private posed = -1
  private presented?: { state: State; id: string; tick: number }
  private width: number
  private height: number
  constructor(model: Object3D, width = 448, height = 280) {
    this.width = width
    this.height = height
    this.stage = new Stage(model)
    this.camera = new PerspectiveCamera(57, width / height, 0.036, 54)
    const renderer = (this.renderer = new WebGLRenderer({
      canvas: document.createElement('canvas'),
      powerPreference: 'high-performance',
    }))
    renderer.setSize(width, height, false)
    renderer.toneMapping = NeutralToneMapping
    renderer.toneMappingExposure = 1.06
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = PCFShadowMap
    renderer.shadowMap.autoUpdate = false
    const depth = new DepthTexture(width, height, UnsignedIntType)
    this.target = new WebGLRenderTarget(width, height, {
      type: renderer.extensions.has('EXT_color_buffer_float') ? HalfFloatType : UnsignedByteType,
      depthTexture: depth,
      samples: 4,
    })
    this.packed = new WebGLRenderTarget(width, height, { depthBuffer: false })
    this.pixels = new Uint8Array(width * height * 4)
    this.display = pass(
      'rgbMap',
      this.target.texture,
      `
      gl_FragColor=texture2D(rgbMap,vUv);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>`,
    )
    this.pack = pass(
      'distanceMap',
      depth,
      'gl_FragColor=packDepthToRGBA(texture2D(distanceMap,vUv).x);',
    )
    this.sampleAt = depthSample(renderer, this.target, this.packed, this.pack)
  }
  arrange(s: State) {
    this.presented = undefined
    this.stage.arrange(s)
    this.projections.clear()
    this.posed = -1
    this.renderer.shadowMap.needsUpdate = true
  }
  // Re-render a deliberate inspection with the same head, lens, lights and
  // occluders. Record depth at the actual resolution of the supplied image.
  read: Vision = (s, p, frame) => this.draw(s, p, frame, 1)
  detailed: Vision = (s, p, frame) => this.draw(s, p, frame, 2)
  private render(s: State, p: State['people'][number], scale: number) {
    this.presented = undefined
    const { stage, renderer, camera, target } = this
    if (target.width !== this.width * scale) {
      const w = this.width * scale,
        h = this.height * scale
      target.setSize(w, h)
      this.packed.setSize(w, h)
      renderer.setSize(w, h, false)
      this.pixels = new Uint8Array(w * h * 4)
    }
    const gl = renderer.getContext()
    if (gl.isContextLost()) throw new Error('First-person WebGL context lost')
    if (this.posed !== s.tick) {
      stage.pose(s)
      this.posed = s.tick
    }
    stage.eyes(camera, p)
    renderer.setRenderTarget(target)
    renderer.render(stage.scene, camera)
  }
  // A continuous spectator view from the same eye socket and optics.
  // Avoid reading back pixels, storing frames or creating aim leases.
  present(s: State, p: State['people'][number], scale: 2 | 3 | 4) {
    this.render(s, p, scale)
    this.renderer.setRenderTarget(null)
    this.display.render(this.renderer)
    this.presented = { state: s, id: p.id, tick: s.tick }
  }
  // A local player may click the image currently on screen. Read its
  // original depth buffer once, in a separate, short-lived projection.
  // This never opens, extends or replaces an agent's frame lease.
  onScreen(s: State, id: string, act: (depth: Projections, frame: number) => boolean) {
    const shown = this.presented
    if (!shown || shown.state !== s || shown.tick !== s.tick || shown.id !== id) return false
    const depth = new Projections()
    depth.visibleClearance = true
    const frame = s.tick + 1
    this.surface(depth, id, frame, s.tick)
    try {
      return act(depth, frame)
    } finally {
      depth.clear()
    }
  }
  // A demonstration starts with the exact displayed image. Trying the
  // movement again requires a new exposure from the actor's current eye.
  // No exposure, depth map or frame lease survives the callback.
  study(
    s: State,
    p: State['people'][number],
    displayed: boolean,
    act: (view: Field, depth: Projections) => boolean,
  ) {
    if (!s.people.includes(p)) return false
    if (displayed) {
      const shown = this.presented
      if (!shown || shown.state !== s || shown.tick !== s.tick || shown.id !== p.id) return false
    } else this.render(s, p, 1)
    const depth = new Projections()
    depth.visibleClearance = true
    this.surface(depth, p.id, s.tick, s.tick, true)
    try {
      const picture = depth.visualField(p.id, s.tick, this.pixels)
      return !!picture && act(picture, depth)
    } finally {
      depth.clear()
    }
  }
  // Start only on the actual displayed colour/depth pair. Between
  // decisions the same eyes can refresh the private trace at 6 Hz.
  follow(s: State, p: State['people'][number], tracker: Pursuit, start = false) {
    const shown = this.presented
    if (start) {
      if (!shown || shown.state !== s || shown.tick !== s.tick || shown.id !== p.id) return false
    } else this.render(s, p, this.target.width / this.width)
    const depth = new Projections()
    this.surface(depth, p.id, s.tick, s.tick, true)
    tracker.see(depth.visualField(p.id, s.tick, this.pixels), false)
    return true
  }
  private surface(view: Projections, id: string, frame: number, tick: number, color = false) {
    const {
      renderer,
      camera,
      target: { width, height },
    } = this
    renderer.setRenderTarget(this.packed)
    this.pack.render(renderer)
    // Submit both passes before the first synchronous GPU read.
    // Sampling a click alone still needs only the depth buffer.
    renderer.setRenderTarget(null)
    if (color) this.display.render(renderer)
    const depth = new Uint8Array(width * height * 4)
    renderer.readRenderTargetPixels(this.packed, 0, 0, width, height, depth)
    if (color) {
      const gl = renderer.getContext()
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, this.pixels)
    }
    view.record(id, frame, tick, camera, width, height, depth, this.sampleAt)
  }
  // A low-latency local sample at the same angle and resolution.
  // Reuse a current exposure if there is one. Extra depth reads never
  // enter a follow track, conversation, appearance memory or aim lease.
  peripheral(s: State, p: State['people'][number]) {
    const seen = this.projections.nearby(p.id, s.tick, s.tick)
    if (seen) return seen
    this.render(s, p, 1)
    const depth = new Projections()
    this.surface(depth, p.id, s.tick, s.tick)
    return depth.nearby(p.id, s.tick, s.tick)
  }
  // Only a visible depth contour from the listener's own camera can
  // refine a coarse bearing. Keep the RGB samples in local optical memory.
  listen(s: State, p: State['people'][number], sector: Search) {
    this.sample(s, p, s.tick, 1)
    return this.projections.orient(p.id, s.tick, s.tick, sector)
  }
  private sample(s: State, p: State['people'][number], frame: number, scale: 1 | 2) {
    this.render(s, p, scale)
    this.surface(this.projections, p.id, frame, s.tick, true)
    this.projections.colors(p.id, frame, this.pixels)
  }
  private draw(s: State, p: State['people'][number], frame: number, scale: 1 | 2) {
    this.sample(s, p, frame, scale)
    const {
      renderer,
      target: { width, height },
    } = this
    const gl = renderer.getContext()
    const png =
      this.encoding === 'rgb'
        ? rgbPNG(this.pixels, width, height)
        : renderer.domElement.toDataURL('image/png')
    if (!png.startsWith('data:image/png;') || gl.getError() !== gl.NO_ERROR)
      throw new Error('First-person capture failed')
    return { width, height, png, luma: luminance(this.pixels, width, height) }
  }
}
