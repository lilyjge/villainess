// Small-scale ambient occlusion for the spectator. Reconstruct visible
// neighbours in metres. The sensor never samples this pass or this depth.
import {
  HalfFloatType,
  NearestFilter,
  RGFormat,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type PerspectiveCamera,
  type WebGLRenderer,
  type DepthTexture,
} from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

export const fullscreen = `varying vec2 vUv;
void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }`
export const viewDepth = `
 varying vec2 vUv;
 uniform sampler2D depthMap;
 uniform vec2 size;
 uniform float near,far;
 float distanceAt(vec2 uv){
  float z=texture2D(depthMap,uv).x;
  return near*far/(far-z*(far-near));
 }`

export class ContactShade {
  private target = new WebGLRenderTarget(1, 1, {
    type: HalfFloatType,
    format: RGFormat,
    depthBuffer: false,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
  })
  readonly texture = this.target.texture
  readonly grid = new Vector2()
  private uniforms
  private quad: FullScreenQuad
  constructor(depth: DepthTexture, size: Vector2) {
    this.uniforms = {
      depthMap: { value: depth },
      size: { value: size },
      near: { value: 0.035 },
      far: { value: 72 },
      tangent: { value: new Vector2() },
    }
    this.quad = new FullScreenQuad(
      new ShaderMaterial({
        uniforms: this.uniforms,
        depthTest: false,
        depthWrite: false,
        vertexShader: fullscreen,
        fragmentShader:
          viewDepth +
          `
     uniform vec2 tangent;
     vec3 positionAt(vec2 uv){
       return vec3((2.*uv-1.)*tangent,-1.)*distanceAt(uv);
     }
     // Derive the normal on the near side of a silhouette.
     vec3 delta(vec2 uv,vec3 center,vec2 offset){
       vec3 a=positionAt(uv+offset)-center;
       vec3 b=center-positionAt(uv-offset);
       return abs(a.z)<abs(b.z)?a:b;
     }
     void main(){
       vec2 uv=(floor(vUv*size)+.5)/size;
       vec3 p=positionAt(uv);
       float d=-p.z;
       if(d>=far-.01){gl_FragColor=vec4(0.,d,0.,1.);return;}
       vec3 a=delta(uv,p,vec2(1./size.x,0.));
       vec3 b=delta(uv,p,vec2(0.,1./size.y));
       vec3 normal=cross(a,b);
       normal*=inversesqrt(max(dot(normal,normal),1.e-16));
       float pitch=2.*tangent.y*d/size.y;
       float radius=clamp(d*.052,.09,.47);
       float pixels=clamp(radius/pitch,3.,96.);
       float phase=6.283185*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005838))));
       vec2 direction=vec2(cos(phase),sin(phase));
       mat2 arc=mat2(-.73737,.67549,-.67549,-.73737);
       float sum=0.;
       for(int i=0;i<20;i++){
         direction=arc*direction;
         float r=(float(i)+.6)/20.;
         vec2 tap=uv+floor(direction*(1.+pixels*r*r)+.5)/size;
         vec3 q=positionAt(clamp(tap,.5/size,1.-.5/size))-p;
         float len2=max(dot(q,q),1.e-10);
         float above=dot(normal,q)-max(.0008,pitch*.09);
         float angle=max(0.,above*inversesqrt(len2)-.075);
         float w=max(0.,1.-len2/(radius*radius));
         sum+=angle*w*w;
       }
       gl_FragColor=vec4(min(.72,sum*.14),d,0.,1.);
     }`,
      }),
    )
  }
  render(renderer: WebGLRenderer, camera: PerspectiveCamera, size: Vector2) {
    this.grid.set(Math.ceil(size.x / 2), Math.ceil(size.y / 2))
    this.target.setSize(this.grid.x, this.grid.y)
    this.uniforms.near.value = camera.near
    this.uniforms.far.value = camera.far
    const y = Math.tan((camera.fov * Math.PI) / 360)
    this.uniforms.tangent.value.set(y * camera.aspect, y)
    renderer.setRenderTarget(this.target)
    this.quad.render(renderer)
  }
}

// Bilateral reconstruction keeps a foreground sleeve from casting a
// screen-space outline on a wall several metres behind it.
export const applyShade = `
 uniform sampler2D shade;
 uniform vec2 grid;
 uniform float amount;
 float contact(float d){
   vec2 origin=floor(vUv*grid)+.5;
   float occ=0.;
   float total=.001;
   for(int i=-1;i<=1;i++) for(int j=-1;j<=1;j++){
     vec2 sampleAt=origin+vec2(float(i),float(j));
     vec2 offset=sampleAt-vUv*grid;
     vec2 data=texture2D(shade,sampleAt/grid).rg;
     float diff=(data.y-d)/(.005+.011*d);
     float weight=exp2(-dot(offset,offset)*.61-diff*diff);
     total+=weight;
     occ+=data.x*weight;
   }
   return 1.-(occ/total)*amount;
 }`
