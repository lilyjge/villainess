import {
  DepthTexture,
  HalfFloatType,
  ShaderMaterial,
  UnsignedIntType,
  Vector2,
  WebGLRenderTarget,
} from 'three'
import type { WebGLRenderer, PerspectiveCamera, Scene } from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

import { ContactShade, applyShade, fullscreen, viewDepth } from './occlusion.ts'

// Close views use the render pass's existing depth. Keep the focal plane and
// anything in front of it sharp, then feather distant scenery with a disk blur.
// The court also uses the same depth for nearby occluders at half resolution.
export class DepthOfField {
  private shade: ContactShade
  private available: boolean
  private size = new Vector2()
  private target: WebGLRenderTarget
  private quad: FullScreenQuad
  private uniforms
  constructor(renderer: WebGLRenderer) {
    this.available = renderer.extensions.has('EXT_color_buffer_float')
    const depth = new DepthTexture(1, 1, UnsignedIntType)
    this.target = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType,
      depthTexture: depth,
      samples: Math.min(4, renderer.capabilities.maxSamples),
    })
    this.shade = new ContactShade(depth, this.size)
    this.uniforms = {
      shade: { value: this.shade.texture },
      grid: { value: this.shade.grid },
      amount: { value: 0 },
      sceneMap: { value: this.target.texture },
      depthMap: { value: depth },
      size: { value: this.size },
      near: { value: 0.035 },
      far: { value: 72 },
      focus: { value: 5 },
      strength: { value: 1 },
    }
    this.quad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: fullscreen,
        fragmentShader:
          viewDepth +
          applyShade +
          `
        uniform sampler2D sceneMap;
        uniform float focus,strength;
        void main(){
          vec3 color=texture2D(sceneMap,vUv).rgb;
          float depth=distanceAt(vUv);
          float radius=strength*max(0., 1.-(focus+.19)/depth) * size.y / (60.*max(1.28,focus));
          if(radius>.45){
            vec3 sum=color;float total=1.;
            vec2 axis=vec2(1.,0.);
            mat2 spin=mat2(-.73737,.67549,-.67549,-.73737);
            for(int i=0;i<16;i++){
              axis=spin*axis;
              vec2 uv=vUv+axis*(sqrt((float(i)+.5)/16.)*radius)/size;
              float weight=smoothstep(focus+.08,focus+.53,distanceAt(uv));
              vec3 sampleColor=texture2D(sceneMap,uv).rgb;
              sum+=weight*sampleColor;total+=weight;
            }
            color=mix(color,sum/total,smoothstep(.45,1.5,radius));
          }
          if(amount>0.)color*=contact(depth);
          gl_FragColor=vec4(color,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
      }),
    )
  }
  render(
    renderer: WebGLRenderer,
    scene: Scene,
    camera: PerspectiveCamera,
    focus: number,
    solo: boolean,
    contact = false,
  ) {
    const blur = solo && focus < 7.2
    if (!this.available || (!blur && !contact)) {
      renderer.render(scene, camera)
      return
    }
    renderer.getDrawingBufferSize(this.size)
    this.target.setSize(this.size.x, this.size.y)
    this.uniforms.focus.value = focus
    this.uniforms.near.value = camera.near
    this.uniforms.far.value = camera.far
    this.uniforms.strength.value = blur ? Math.min(1, (7.2 - focus) / 1.25) : 0
    this.uniforms.amount.value = contact ? Math.min(1, Math.max(0.48, focus / 3)) : 0
    renderer.setRenderTarget(this.target)
    renderer.render(scene, camera)
    // Keep the stage's draw statistics across the full-screen pass.
    renderer.info.autoReset = false
    if (contact) this.shade.render(renderer, camera, this.size)
    renderer.setRenderTarget(null)
    this.quad.render(renderer)
    renderer.info.autoReset = true
  }
}
