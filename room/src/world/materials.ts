import { Color, IUniform, Material, MeshPhysicalMaterial, MeshStandardMaterial, Texture, Vector2, Vector3, DoubleSide, FrontSide, ShaderChunk } from 'three'
import { brushed, file, paperGrain, plasticGrain, smudges } from './textures'

export type Atlas = 'arch' | 'furn' | null
export const GROUPS = ['lamp', 'ambient', 'rack', 'sky', 'sun', 'tv'] as const
export type Group = (typeof GROUPS)[number]

/** Un uniforme de color por grupo de luz y atlas; Lighting los mueve y todo el cuarto responde. */
export const lm = {
  arch: { a: { value: null as Texture | null }, b: { value: null as Texture | null }, c: { value: GROUPS.map(() => new Vector3()) } },
  furn: { a: { value: null as Texture | null }, b: { value: null as Texture | null }, c: { value: GROUPS.map(() => new Vector3()) } }
}

/** Añade los mapas de luz por grupos y quita la difusa de las luces puntuales, que ya viene horneada. */
export function lightmapped(m: MeshStandardMaterial, atlas: 'arch' | 'furn') {
  const u = lm[atlas]
  const prev = m.onBeforeCompile
  m.onBeforeCompile = (s, r) => {
    prev?.call(m, s, r)
    Object.assign(s.uniforms, { lmA: u.a, lmB: u.b, lmC: u.c } satisfies Record<string, IUniform>)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 lmuv;\nvarying vec2 vLm;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvLm = lmuv;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D lmA, lmB;\nuniform vec3 lmC[6];\nvarying vec2 vLm;')
      .replace('#include <lights_fragment_begin>', CHUNK_BEGIN)
      .replace('#include <lights_fragment_maps>', /* glsl */ `
        vec3 la = texture2D(lmA, vLm).rgb; la *= la;
        vec3 lb = texture2D(lmB, vLm).rgb; lb *= lb;
        irradiance += la.r*lmC[0] + la.g*lmC[1] + la.b*lmC[2] + lb.r*lmC[3] + lb.g*lmC[4] + lb.b*lmC[5];
        float specOcc = mix(0.10, 1.0, smoothstep(0.0, 0.30, la.g + la.b*0.25 + lb.r*0.2));
        #include <lights_fragment_maps>
        iblIrradiance = irradiance;
        radiance *= specOcc;
        #ifdef USE_CLEARCOAT
          clearcoatRadiance *= specOcc;
        #endif`)
  }
  m.customProgramCacheKey = () => 'lm' + (m.userData.key ?? '')
  return m
}

let CHUNK_BEGIN = '#include <lights_fragment_begin>'
/** Sin luces puntuales: los cristales reflejan el cuarto, no bombillas de mentira. */
export const NO_POINTS = ShaderChunk.lights_fragment_begin.replaceAll('NUM_POINT_LIGHTS', '0')
{
  // la difusa de los puntos se descarta en superficies horneadas; su brillo especular se queda
  const src = ShaderChunk.lights_fragment_begin
  const a = '#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )'
  const b = '#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )'
  if (!src.includes(a) || !src.includes(b)) console.error('three cambió lights_fragment_begin: revisa materials.ts')
  // tope de energía por píxel: sin chispas en los cantos biselados
  ShaderChunk.opaque_fragment = 'outgoingLight = min(outgoingLight, vec3(9.0));\n' + ShaderChunk.opaque_fragment
  CHUNK_BEGIN = src.replace(a, 'vec3 keepDiffuse = reflectedLight.directDiffuse;\n' + a).replace(b, 'reflectedLight.directDiffuse = keepDiffuse;\n' + b)
}

/** Plástico transparente: lo que refleja tapa, lo demás deja pasar. Sin pase de transmisión. */
export function clearPlastic(opts: { color?: number; opacity?: number; roughness?: number; tint?: number } = {}) {
  const m = new MeshPhysicalMaterial({
    color: opts.color ?? 0xdfe8ea, roughness: opts.roughness ?? 0.07, metalness: 0, ior: 1.5,
    transparent: true, opacity: opts.opacity ?? 0.1, depthWrite: false, side: FrontSide,
    roughnessMap: smudges(), envMapIntensity: 1.15, specularIntensity: 1
  })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular;
      float fr = pow(1.0 - saturate(abs(dot(normalize(vViewPosition), normal))), 4.0);
      float a = saturate(diffuseColor.a + max(spec.r, max(spec.g, spec.b)) * 0.9 + fr * 0.22);
      vec3 body = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;
      gl_FragColor = vec4(min(body * diffuseColor.a + spec, vec3(9.0)) / max(a, 0.001), a);`)
      .replace('#include <lights_fragment_begin>', NO_POINTS)
  }
  m.customProgramCacheKey = () => 'clear'
  return m
}

type Def = () => MeshStandardMaterial
const std = (p: ConstructorParameters<typeof MeshStandardMaterial>[0]) => new MeshStandardMaterial(p)
const phy = (p: ConstructorParameters<typeof MeshPhysicalMaterial>[0]) => new MeshPhysicalMaterial(p)
const wood = (tint: number, rough: number, coat = 0.25) => phy({
  color: tint, map: file('walnut_Diffuse', true, 1), roughnessMap: file('walnut_Rough'), normalMap: file('walnut_nor_gl'),
  normalScale: new Vector2(0.5, 0.5), roughness: rough, clearcoat: coat, clearcoatRoughness: 0.35
})
const plastic = (color: number, roughness: number, grain = 0.25) => std({ color, roughness, bumpMap: plasticGrain(), bumpScale: grain, roughnessMap: smudges() })
const metal = (color: number, roughness: number, metalness = 1) => std({ color, roughness, metalness })

/** Color de la pintura de la pared; se cambia en vivo desde los ajustes. */
export const wallColor = new Color(0x2f5c5c)

const DEFS: Record<string, Def> = {
  wall: () => { const m = std({ map: null, normalMap: file('wall_nor_gl', false, 1), normalScale: new Vector2(0.7, 0.7), roughnessMap: file('wall_Rough'), roughness: 1.15 }); m.color = wallColor; return m },
  floor: () => std({ map: file('floor_Diffuse', true), roughnessMap: file('floor_Rough'), normalMap: file('floor_nor_gl'), roughness: 0.8 }),
  trim: () => std({ color: 0xb9b2a0, roughness: 0.55, bumpMap: plasticGrain(), bumpScale: 0.1 }),
  walnut: () => wood(0xbf9a7e, 0.75),
  walnut_dark: () => wood(0x6b4a38, 0.85, 0.08),
  silver: () => phy({ color: 0xc9c7c0, metalness: 0.9, roughness: 0.62, roughnessMap: brushed(), anisotropy: 0.75, bumpMap: brushed(), bumpScale: 0.12 }),
  silver_dark: () => phy({ color: 0x55565a, metalness: 0.85, roughness: 0.6, roughnessMap: brushed(), anisotropy: 0.6 }),
  key: () => std({ color: 0xb9b7b0, metalness: 0.55, roughness: 0.42, roughnessMap: smudges() }),
  key_red: () => plastic(0xb5261a, 0.5, 0.05),
  chassis: () => std({ color: 0x17181a, roughness: 0.75, metalness: 0.4, bumpMap: plasticGrain(), bumpScale: 0.3 }),
  black: () => std({ color: 0x0c0c0d, roughness: 0.6 }),
  dark: () => std({ color: 0x0c0c0d, roughness: 0.7 }),
  rubber: () => std({ color: 0x0b0b0b, roughness: 0.92 }),
  knob: () => phy({ color: 0xd6d4cc, metalness: 1, roughness: 0.32, anisotropy: 0.5 }),
  steel: () => metal(0xc4c5c8, 0.24),
  brass: () => metal(0xc99a4a, 0.34),
  glass: () => phy({ color: 0x050506, roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 }),
  cone: () => std({ color: 0x1b1b1d, roughness: 0.95, bumpMap: paperGrain(), bumpScale: 0.6 }),
  dome: () => std({ color: 0x8f8a80, roughness: 0.55 }),
  tvshell: () => plastic(0xd6c7a4, 0.62, 0.12),
  tvface: () => plastic(0x171614, 0.6, 0.35),
  tvknob: () => plastic(0x1d1d1d, 0.45, 0.1),
  screen: () => phy({ color: 0x0b0d0d, roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.02 }),
  wmblue: () => std({ color: 0x24477f, metalness: 0.65, roughness: 0.4, roughnessMap: brushed() }),
  wmsilver: () => std({ color: 0xc2c4c8, metalness: 0.9, roughness: 0.42, roughnessMap: brushed() }),
  orange: () => plastic(0xe5541a, 0.5, 0.1),
  foam: () => std({ color: 0xe0571e, roughness: 1, bumpMap: paperGrain(), bumpScale: 3 }),
  mat_green: () => std({ color: 0x1d4a41, roughness: 0.85, bumpMap: plasticGrain(), bumpScale: 0.3 }),
  paper: () => std({ color: 0xe6dcc4, roughness: 0.9, bumpMap: paperGrain(), bumpScale: 0.25 }),
  card: () => std({ color: 0xa87b4b, roughness: 0.95, bumpMap: paperGrain(), bumpScale: 0.9 }),
  ceramic: () => phy({ color: 0x9c978c, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.12 }),
  frame: () => std({ color: 0x16130f, roughness: 0.45 }),
  poster: () => std({ color: 0xffffff, roughness: 0.8 }),
  clockface: () => std({ color: 0xffffff, roughness: 0.7 }),
  dymo: () => plastic(0x2c6f8f, 0.5, 0.15),
  tape_a: () => plastic(0xc9573a, 0.55, 0.05),
  tape_b: () => plastic(0x2d7a80, 0.55, 0.05),
  tape_c: () => plastic(0xd9ab3c, 0.55, 0.05),
  cloth: () => std({ color: 0x1b120c, roughness: 0.25 }),
  hub: () => std({ color: 0xe8e4d8, roughness: 0.5 }),
  felt: () => std({ color: 0xb09a72, roughness: 1 }),
  copper: () => metal(0xc58a52, 0.35),
  tapefilm: () => std({ color: 0x3a2418, roughness: 0.28, metalness: 0.2 }),
  shell: () => plastic(0x1a1a1c, 0.5, 0.18)
}

const made = new Map<string, Material>()
/** Material compartido por nombre. Los de `ph_*` conservan sus texturas originales. */
export function material(name: string, atlas: Atlas, original?: Material): Material {
  const key = `${name}|${atlas}`
  let m = made.get(key)
  if (m) return m
  const def = DEFS[name]
  if (def) {
    const s = def()
    s.name = name
    s.userData.key = name
    m = atlas ? lightmapped(s, atlas) : s
  } else {
    m = original ?? std({ color: 0xff00ff })
    const s = m as MeshStandardMaterial
    if (name.startsWith('ph_plant_1')) { s.side = DoubleSide; s.alphaTest = 0.4; s.transparent = false }
  }
  made.set(key, m)
  return m
}
