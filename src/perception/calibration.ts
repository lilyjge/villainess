import { ShaderMaterial, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { depthAt } from './flow.ts'

// A multisampled colour pixel blends several rays. Resolved depth can
// belong to just one. Locate that ray using two opposing slopes per axis
// on the same GPU and targets as the eye, before drawing the first scene.
// If the offset depends on the slope, retain the nominal pixel centre.
export function depthSample(
  renderer: WebGLRenderer,
  target: WebGLRenderTarget,
  packed: WebGLRenderTarget,
  pack: FullScreenQuad,
) {
  if (target.samples < 2) return
  const material = new ShaderMaterial({
    uniforms: { slope: { value: [0, 0] } },
    vertexShader: `uniform vec2 slope;
      void main(){ gl_Position=vec4(position.xy,0.25*dot(position.xy,slope),1.); }`,
    fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }',
  })
  const plane = new FullScreenQuad(material)
  const depth = new Uint8Array(4)
  const { width, height } = target
  const x = Math.floor(width / 2),
    y = Math.floor(height / 2)
  const sample = (a: number, b: number) => {
    material.uniforms.slope.value = [a, b]
    renderer.setRenderTarget(target)
    plane.render(renderer)
    renderer.setRenderTarget(packed)
    pack.render(renderer)
    renderer.readRenderTargetPixels(packed, x, y, 1, 1, depth)
    return (depthAt({ width: 1, depth }, 0, 0) - 0.5) * 4
  }
  const previous = renderer.getRenderTarget()
  try {
    function axis(size: number, origin: number, forward: number, reverse: number) {
      const lo = size * (0.5 + forward) - origin
      const hi = size * (0.5 - reverse) - origin
      if (Math.min(lo, hi) >= 0 && Math.max(lo, hi) <= 1 && Math.abs(hi - lo) < 0.01)
        return Math.round((hi + lo) * 128) / 256
      return 0.5
    }
    return {
      x: axis(width, x, sample(1, 0), sample(-1, 0)),
      y: axis(height, y, sample(0, 1), sample(0, -1)),
    }
  } finally {
    renderer.setRenderTarget(previous)
    plane.dispose()
    material.dispose()
  }
}
