// Diffuse light obscured just above a horizontal support. Use the moving
// sole and item surfaces, including when the caster is outside the view.
// Only the spectator constructs this pass.
import {
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three'
import type { Rig } from '../motion/rig.ts'
import type { Item, State, XYZ } from '../world/types.ts'
import { rotate } from '../world/orientation.ts'

const rotation = new Quaternion()
const material = () =>
  new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetUnits: -1,
    vertexShader: `
    attribute vec4 base, shape, support, axis;
    varying vec2 local, horizontal;
    varying vec4 measure, bounds;
    varying float strength;
    void main() {
      local = vec2(position.x,-position.y) * (shape.xy + base.w) * 2.;
      horizontal = base.xz + axis.xy * local.x + vec2(-axis.y,axis.x) * local.y;
      measure = shape;
      strength = axis.z;
      bounds = support;
      vec3 world = vec3(horizontal.x,base.y+.0007,horizontal.y);
      gl_Position = projectionMatrix * viewMatrix * vec4(world,1.);
    }`,
    fragmentShader: `
    varying vec2 local, horizontal;
    varying vec4 measure,bounds;
    varying float strength;
    // Approximate the projected solid angle by separating the two
    // infinite-strip integrals. The angular size decreases with height.
    float strip(float x,float h){
      return x*inversesqrt(x*x+h*h);
    }
    float visibility(vec2 span, float gap){
      vec2 x=span-abs(local);
      vec2 y=span+abs(local);
      return .25*(strip(x.x,gap)+strip(y.x,gap))*(strip(x.y,gap)+strip(y.y,gap));
    }
    void main(){
      if(any(greaterThan(abs(horizontal-bounds.xy),bounds.zw))) discard;
      float t=clamp(.5+.5*local.x/measure.x,0.,1.);
      float gap=max(0.,mix(measure.z,measure.w,t));
      float soft=visibility(measure.xy,gap+.047);
      float edge=visibility(measure.xy,gap+.012);
      float opacity=strength*(.51*soft+.49*edge)*(1.-smoothstep(.13,.29,gap));
      gl_FragColor=vec4(.013,.007,.012,opacity);
    }`,
  })

// Fit the horizontal projection of an oriented solid. Tilt raises
// one end and blurs just that end of its shadow.
export function under(item: Item) {
  const { width, height, depth, rotation: q } = item
  const axes = [
    { x: width, y: 0, z: 0 },
    { x: 0, y: height, z: 0 },
    { x: 0, y: 0, z: depth },
  ].map((v) => (q ? rotate(q, v) : v))
  const horizontal = (v: XYZ) => v.x * v.x + v.z * v.z
  const long = axes.reduce((a, b) => (horizontal(a) >= horizontal(b) ? a : b))
  const length = Math.sqrt(horizontal(long))
  const dx = long.x / length,
    dz = long.z / length
  const span = (x: number, z: number) => {
    const d = axes.map((a) => Math.abs(a.x * x + a.z * z))
    return d[1] + (item.shape === 'cylinder' ? Math.hypot(d[0], d[2]) : d[0] + d[2])
  }
  return { dx, dz, length: span(dx, dz), width: span(-dz, dx), rise: long.y }
}

export class Grounding {
  private base: InstancedBufferAttribute
  private shape: InstancedBufferAttribute
  private support: InstancedBufferAttribute
  private axis: InstancedBufferAttribute
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>
  private count = 0
  constructor(capacity: number) {
    const geometry = new InstancedBufferGeometry()
    const plane = new PlaneGeometry(1, 1)
    geometry.setIndex(plane.index)
    geometry.setAttribute('position', plane.getAttribute('position'))
    const data = (name: string) => {
      const attribute = new InstancedBufferAttribute(new Float32Array(4 * capacity), 4)
      attribute.setUsage(DynamicDrawUsage)
      geometry.setAttribute(name, attribute)
      return attribute
    }
    this.base = data('base')
    this.axis = data('axis')
    this.shape = data('shape')
    this.support = data('support')
    this.mesh = new Mesh(geometry, material())
    this.mesh.name = 'Near-surface light'
    this.mesh.frustumCulled = false
    this.mesh.raycast = () => {}
    geometry.instanceCount = 0
  }
  begin() {
    this.count = 0
  }
  private patch(
    x: number,
    y: number,
    z: number,
    dx: number,
    dz: number,
    length: number,
    width: number,
    a: number,
    b: number,
    strength: number,
  ) {
    const i = this.count++
    this.base.setXYZW(i, x, y, z, 0.14 + Math.min(0.25, Math.max(a, b)))
    this.axis.setXYZW(i, dx, dz, strength, 0)
    this.shape.setXYZW(i, length / 2, width / 2, a, b)
    this.support.setXYZW(i, x, z, 1000, 1000)
    return i
  }
  feet(r: Rig) {
    for (const side of ['_L', '_R']) {
      const a = r.socket('Foot' + side, new Vector3(0, -0.081, -0.047), rotation)
      const b = r.socket('Toe' + side, new Vector3(0, -0.029, 0.069), rotation)
      const dx = b.x - a.x,
        dz = b.z - a.z
      const length = Math.hypot(dx, dz)
      if (length < 0.01) continue
      this.patch(
        (a.x + b.x) / 2,
        0,
        (a.z + b.z) / 2,
        dx / length,
        dz / length,
        length,
        0.075,
        a.y,
        b.y,
        0.86,
      )
    }
  }
  load(s: State, item: Item, base: XYZ) {
    const { x, y, z } = base
    const { dx, dz, length, width, rise } = under(item)
    const radius = Math.hypot(length, width) * 0.5 + 0.16
    let surface
    let level = 0
    for (const t of s.tables) {
      const top = t.y + t.height
      if (top <= level || top > y + 0.004) continue
      if (Math.abs(x - t.x) > t.width / 2 + radius || Math.abs(z - t.z) > t.depth / 2 + radius)
        continue
      surface = t
      level = top
    }
    const gap = y - level
    if (gap > 0.29) return
    const i = this.patch(
      x,
      level,
      z,
      dx,
      dz,
      length,
      width,
      gap + Math.max(0, -rise),
      gap + Math.max(0, rise),
      0.84,
    )
    if (surface) this.support.setXYZW(i, surface.x, surface.z, surface.width / 2, surface.depth / 2)
  }
  finish() {
    this.mesh.geometry.instanceCount = this.count
    for (const attr of [this.base, this.axis, this.shape, this.support]) attr.needsUpdate = true
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
