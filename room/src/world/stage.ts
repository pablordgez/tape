import { CubeCamera, HalfFloatType, PCFShadowMap, PMREMGenerator, Scene, Texture, WebGLCubeRenderTarget, WebGLRenderer, NoToneMapping, SRGBColorSpace, Uniform, Object3D } from 'three'
import { BlendFunction, BloomEffect, DepthOfFieldEffect, Effect, EffectComposer, EffectPass, RenderPass, ToneMappingEffect, ToneMappingMode } from 'postprocessing'
import { N8AOPostPass } from 'n8ao'
import { CameraRig } from './camera'
import { Behind } from './behind'
import type { Lighting } from './lighting'

/** Diafragma: se aplica en lineal, antes del mapeo de tonos. */
class ExposureEffect extends Effect {
  constructor() { super('Exposure', 'uniform float uE; void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){ o = vec4(i.rgb*uE, i.a); }', { uniforms: new Map<string, Uniform>([['uE', new Uniform(1)]]) }) }
  set value(v: number) { this.uniforms.get('uE')!.value = v }
}

/** Acabado de copia fotográfica: viraje cálido, halo, viñeta y grano vivo. */
class FilmEffect extends Effect {
  constructor() {
    super('Film', /* glsl */ `
      uniform float grain, vig, uSat; uniform float uT;
      float hash(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
      void mainImage(const in vec4 i, const in vec2 uv, out vec4 o){
        vec3 c = i.rgb;
        float l = dot(c, vec3(.2126,.7152,.0722));
        c = max(mix(vec3(l), c, uSat), 0.);
        // curva en S suave sobre la luz percibida: negros que pesan sin quemar el papel
        vec3 p = pow(c, vec3(.4545)); p = mix(p, p*p*(3.-2.*p), .42); c = pow(p, vec3(2.2));
        c = mix(c, c*vec3(1.035,1.0,.945), smoothstep(.15,.9,l));
        c = mix(c, c*vec3(.95,1.0,1.07)+vec3(.000,.0016,.0036), 1.-smoothstep(.0,.30,l));
        vec2 d = (uv-.5)*vec2(1.0,.86);
        c *= mix(1., smoothstep(.92,.28,length(d)), vig);
        float g = hash(uv*resolution + fract(uT)*917.) + hash(uv*resolution*.5 + fract(uT*1.3)*431.) - 1.;
        c = pow(max(pow(max(c,0.), vec3(.4545)) + g*grain*(.55+.45*(1.-l)), 0.), vec3(2.2));
        o = vec4(c, i.a);
      }`, { blendFunction: BlendFunction.NORMAL, uniforms: new Map<string, Uniform>([['grain', new Uniform(0.016)], ['vig', new Uniform(0.55)], ['uSat', new Uniform(1.14)], ['uT', new Uniform(0)]]) })
  }
  update(_r: unknown, _b: unknown, dt?: number) { const u = this.uniforms.get('uT')!; u.value = (u.value + (dt ?? 0)) % 10 }
}

export type Quality = 'low' | 'medium' | 'high'

export class Stage {
  readonly scene = new Scene()
  readonly rig = new CameraRig()
  readonly gl: WebGLRenderer
  readonly composer: EffectComposer
  private ao: any
  private dof: DepthOfFieldEffect
  private dofPass: EffectPass
  private bloom: BloomEffect
  readonly film = new FilmEffect()
  private exposure = new ExposureEffect()
  private cube = new WebGLCubeRenderTarget(256, { type: HalfFloatType, generateMipmaps: false })
  private cubeCam = new CubeCamera(0.2, 80, this.cube)
  private pmrem: PMREMGenerator
  private envRT: { texture: Texture; dispose(): void } | null = null
  private envVersion = -1
  private envAge = 0
  private behind: Behind
  width = 1; height = 1
  quality: Quality = 'high'
  /** Lo que no debe salir en los reflejos (tarda o se mueve). */
  readonly hideFromEnv: Object3D[] = []

  constructor(readonly el: HTMLCanvasElement, readonly light: Lighting) {
    this.gl = new WebGLRenderer({ canvas: el, antialias: false, powerPreference: 'high-performance', stencil: false, depth: false })
    this.gl.toneMapping = NoToneMapping
    this.gl.outputColorSpace = SRGBColorSpace
    this.gl.shadowMap.enabled = true
    this.gl.shadowMap.type = PCFShadowMap
    this.gl.info.autoReset = false
    this.pmrem = new PMREMGenerator(this.gl)
    this.composer = new EffectComposer(this.gl, { frameBufferType: HalfFloatType, multisampling: 4 })
    const cam = this.rig.camera
    this.composer.addPass(new RenderPass(this.scene, cam))
    this.ao = new N8AOPostPass(this.scene, cam, 1, 1)
    Object.assign(this.ao.configuration, { aoRadius: 0.9, distanceFalloff: 0.5, intensity: 2.2, gammaCorrection: false, halfRes: true, depthAwareUpsampling: true })
    this.ao.setQualityMode('Medium')
    this.composer.addPass(this.ao)
    this.dof = new DepthOfFieldEffect(cam, { bokehScale: 3, resolutionScale: 0.5, worldFocusDistance: 10, worldFocusRange: 6 })
    this.dofPass = new EffectPass(cam, this.dof)
    this.composer.addPass(this.dofPass)
    this.bloom = new BloomEffect({ intensity: 0.75, luminanceThreshold: 0.95, luminanceSmoothing: 0.35, mipmapBlur: true, radius: 0.72 })
    this.composer.addPass(new EffectPass(cam, this.bloom, this.exposure, new ToneMappingEffect({ mode: ToneMappingMode.AGX }), this.film))
    this.behind = new Behind(light)
    this.scene.add(light.group, this.behind.group)
  }

  setQuality(q: Quality) {
    this.quality = q
    this.ao.enabled = q !== 'low'
    this.ao.setQualityMode(q === 'high' ? 'Medium' : 'Performance')
    this.composer.multisampling = q === 'low' ? 0 : q === 'medium' ? 2 : 4
    const s = q === 'high' ? 2048 : 1024
    for (const l of [this.light.spot, this.light.sun]) if (l.shadow.mapSize.x !== s) { l.shadow.mapSize.set(s, s); l.shadow.map?.dispose(); l.shadow.map = null as any }
    this.resize(this.width, this.height)
  }

  resize(w: number, h: number) {
    this.width = w; this.height = h
    const dpr = Math.min(window.devicePixelRatio, this.quality === 'high' ? 2 : this.quality === 'medium' ? 1.25 : 1)
    // tope de píxeles: en 4K no compensa pintar todos
    const cap = Math.sqrt(Math.min(1, (this.quality === 'high' ? 4.6e6 : this.quality === 'medium' ? 2.4e6 : 1.3e6) / (w * h * dpr * dpr)))
    this.gl.setPixelRatio(dpr * cap)
    this.composer.setSize(w, h)
  }

  /**
   * Prepara todos los materiales a la vez y sin bloquear. El primer arranque en un equipo no tiene nada en la
   * caché de la gráfica, y compilarlos de uno en uno al dibujar dejaba la ventana parada medio minuto.
   */
  async warm() {
    // unos reflejos vacíos bastan para que cada material se compile ya en su forma definitiva
    const rt = this.pmrem.fromCubemap(this.cube.texture)
    this.scene.environment = rt.texture
    this.envRT = rt
    this.behind.group.visible = true
    this.gl.setRenderTarget(this.composer.inputBuffer)
    const ready = this.gl.compileAsync(this.scene, this.rig.camera)
    this.gl.setRenderTarget(null)
    this.behind.group.visible = false
    await Promise.race([ready, new Promise((r) => setTimeout(r, 20000))])
  }

  /** Reflejos del propio cuarto: se rehacen cuando cambia la luz, no en cada fotograma. */
  private refreshEnv(dt: number) {
    this.envAge += dt
    if (this.envVersion === this.light.version || (this.envAge < 0.22 && this.envRT)) return
    this.envVersion = this.light.version
    this.envAge = 0
    const vis = this.hideFromEnv.map((o) => o.visible)
    this.hideFromEnv.forEach((o) => { o.visible = false })
    this.behind.sync()
    this.behind.group.visible = true
    this.cubeCam.position.set(0.5, 3.4, 5.2)
    this.cubeCam.update(this.gl, this.scene)
    this.behind.group.visible = false
    this.hideFromEnv.forEach((o, i) => { o.visible = vis[i] })
    const rt = this.pmrem.fromCubemap(this.cube.texture)
    this.scene.environment = rt.texture
    this.envRT?.dispose()
    this.envRT = rt
  }

  render(dt: number, t: number) {
    this.rig.update(dt, t, this.width / this.height)
    this.refreshEnv(dt)
    this.exposure.value = this.rig.exposure.value
    this.bloom.luminanceMaterial.threshold = 0.95 / this.rig.exposure.value
    const b = this.rig.blur.value
    this.dofPass.enabled = b > 0.02 && this.quality !== 'low'
    if (this.dofPass.enabled) {
      this.dof.bokehScale = 5.5 * b
      this.dof.cocMaterial.focusDistance = this.rig.focus.value
      this.dof.cocMaterial.focusRange = Math.max(1.2, this.rig.focus.value * 0.8)
    }
    this.gl.info.reset()
    this.composer.render(dt)
  }
}
