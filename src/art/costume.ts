import { MeshStandardMaterial, type SkinnedMesh, type BufferGeometry } from 'three'

// The spectator sees a broad window reflection in the existing pigments.
// Preserve the texture motion of the swept locks as the head turns. Use
// the lengthwise tangent of the UV map, even on a skinned surface.
const hair = `
    vec3 Vp = normalize(vViewPosition);
    vec3 Hp = normalize(Vp + normalize(vec3(-.55,.78,.34)));
    float window = max(0.,dot(normal,Hp));
    float rim = 1.-clamp(dot(Vp,normal),0.,1.);
    vec3 T = vBitangent - dot(vBitangent, normal) * normal;
    T *= inversesqrt(max(dot(T,T),1.e-18));
    float strand = dot(T,Hp);
    float sweep = pow(max(0.,1.-strand*strand),23.);
    float grain = clamp(dot(diffuseColor.rgb,vec3(19.,21.,17.)),.30,1.34);
    vec3 base = mix(outgoingLight,vec3(dot(outgoingLight,vec3(.26,.60,.14))),.22);
    outgoingLight = base * 1.16 + vec3(.020,.018,.020) * (.7+.7*courtSoft);
    outgoingLight += vec3(1.,.92,.90) * grain *
      (.045*sweep*pow(window,3.)+.036*pow(window,11.)+.036*rim*rim*courtSoft);
`

const silk = `
    vec3 Vp = normalize(vViewPosition);
    float rim = 1.-clamp(dot(Vp,normal),0.,1.);
    float light = max(dot(normal,normalize(vec3(-.23,.76,.61))),0.);
    float weave = clamp(texture2D(map,vMapUv).r-.92,-.04,.07);
    outgoingLight *= 1. + .87*weave;
    outgoingLight += sqrt(max(vec3(0.),diffuseColor.rgb)) * vec3(.92,.90,.94) *
       (.033 + .04*light + .19*rim*rim*courtSoft);
`

const polish: Record<string, string> = {
  Hair: hair,
  Fabric: silk,
  Iris: `
    outgoingLight += vec3(.031,.019,.012) * (1.-smoothstep(.06,.55,diffuseColor.r));
  `,
  Thread: ` outgoingLight += .075 * courtSoft * diffuseColor.rgb; `,
  Jade: ` outgoingLight += .15 * courtSoft * diffuseColor.rgb; `,
  Gold: `
    float glint = max(0., dot(normal,normalize(vec3(-.1,.47,1.))));
    outgoingLight += (.20 * courtSoft + .64 * pow(glint,16.)) * diffuseColor.rgb;
  `,
}

export class CostumeLight {
  private combed = new WeakMap<BufferGeometry, BufferGeometry>()
  private sourceMesh = new WeakMap<SkinnedMesh, BufferGeometry>()
  private originals = new WeakMap<SkinnedMesh, MeshStandardMaterial>()
  private finishes = new WeakMap<MeshStandardMaterial, MeshStandardMaterial>()
  apply(piece: SkinnedMesh, enabled: boolean) {
    const source = this.originals.get(piece) ?? piece.material
    if (!(source instanceof MeshStandardMaterial) || !Object.hasOwn(polish, source.name)) return
    if (!enabled) {
      piece.material = source
      if (this.sourceMesh.has(piece)) piece.geometry = this.sourceMesh.get(piece)!
      return
    }
    if ((source.name === 'Hair' || source.name === 'Fabric') && !source.map) return
    if (source.name === 'Hair') {
      // Line the reflection up with the longitudinal texture axis. Smooth
      // vertex tangents avoid a hard stripe at each triangle boundary.
      const original = this.sourceMesh.get(piece) ?? piece.geometry
      if (!original.index || !original.attributes.uv || !original.attributes.normal) return
      if (!this.combed.has(original)) {
        const hair = original.clone()
        hair.computeTangents()
        this.combed.set(original, hair)
      }
      this.sourceMesh.set(piece, original)
      piece.geometry = this.combed.get(original)!
    }
    this.originals.set(piece, source)
    let next = this.finishes.get(source)
    if (!next) {
      next = source.clone()
      if (source.name === 'Hair') {
        next.defines = { ...next.defines, USE_TANGENT: '' }
        next.map = source.map!.clone()
        next.map.anisotropy = 4
        next.map.needsUpdate = true
      }
      // The rig's fabric tint is unique per resident. Retain that binding.
      if (source.name === 'Fabric') next.color = source.color
      next.customProgramCacheKey = () => source.customProgramCacheKey() + '/court/' + source.name
      next.onBeforeCompile = (shader, renderer) => {
        source.onBeforeCompile(shader, renderer)
        shader.fragmentShader = shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'float courtSoft = dot(normal, normalize(vec3(-.38,.7,.78))) * .5 + .5;\n' +
            polish[source.name] + '\n#include <opaque_fragment>',
        )
      }
      this.finishes.set(source, next)
    }
    piece.material = next
  }
}
