/** La tele: seis canales que dibujan la música, vistos por un tubo de rayos catódicos. */
import { AdditiveBlending, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, DynamicDrawUsage, FloatType, GLSL3, HalfFloatType, LineSegments, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshPhysicalMaterial, Object3D, OrthographicCamera, PlaneGeometry, RedFormat, RepeatWrapping, Scene, ShaderMaterial, UnsignedByteType, Vector2, WebGLRenderTarget, WebGLRenderer } from 'three'
import type { Settings } from '@shared/types'
import type { Engine } from '../audio/engine'
import { Spring, clamp } from '../core/motion'
import type { Hands } from '../core/hands'
import type { Player } from '../hifi/player'
import { FONTS } from '../tape/look'
import type { Lighting } from '../world/lighting'
import { NO_POINTS } from '../world/materials'
import type { Room } from '../world/room'
import type { Place } from '../world/views'
import { canvas } from '../world/textures'

export const CHANNELS = ['scope', 'spectrum', 'vu', 'waterfall', 'vector', 'trip'] as const
const W = 960, H = 720, N = 1024, BINS = 256

const VERT = 'out vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0., 1.); }'
const HEAD = /* glsl */ `precision highp float; in vec2 u; out vec4 o;
uniform sampler2D prev, wave, spec, fall, osd; uniform float t, dt, head, gain, hueShift, bass, mid, high, calm, beat, preset, mixp, level, levelR; uniform vec2 res;
float h21(vec2 p){ vec3 q=fract(vec3(p.xyx)*.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec3 hsv(float h,float s,float v){ return v*mix(vec3(1.),clamp(abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.,0.,1.),s); }
mat2 rot(float a){ float c=cos(a),s=sin(a); return mat2(c,-s,s,c); }`

const FRAG: Record<string, string> = {
  // persistencia del fósforo: lo anterior se apaga poco a poco
  fade: `uniform float keep; void main(){ vec3 c = texture(prev,u).rgb; vec2 e=1./res; vec3 b=(texture(prev,u+vec2(e.x,0.)).rgb+texture(prev,u-vec2(e.x,0.)).rgb+texture(prev,u+vec2(0.,e.y)).rgb+texture(prev,u-vec2(0.,e.y)).rgb)*.25; o=vec4(mix(c,b,.16)*keep,1.); }`,
  // túneles por realimentación: la imagen anterior deformada más tinta nueva
  trip: `
    vec2 warp(vec2 p, float k){
      float r=length(p), a=atan(p.y,p.x);
      if(k<.5){ p*=1.-.018-.02*bass; p*=rot(.012+.02*sin(t*.13)); p+=.006*vec2(sin(p.y*7.+t),cos(p.x*6.-t*.8)); }
      else if(k<1.5){ float s=sin(a*5.+t*.3)*.012; p*=1.-.012-s-.02*bass; p*=rot(-.008); }
      else if(k<2.5){ p.x+=.012*sin(p.y*9.+t*.9)*(1.+bass); p.y+=.010*sin(p.x*7.-t*.7); p*=.992; }
      else { vec2 s=sign(p); p=rot(.010+.02*mid)*abs(p); p*=(.985-.02*bass)*s; }
      return p;
    }
    void main(){
      vec2 p=(u-.5)*vec2(res.x/res.y,1.);
      vec2 q=mix(warp(p,preset),warp(p,mod(preset+1.,4.)),mixp);
      vec2 v=q/vec2(res.x/res.y,1.)+.5;
      vec3 c=texture(prev,v).rgb;
      c=mix(c,c.gbr,.012+.01*high);
      c*=mix(.955,.94,calm); c=max(c-.0025,0.);
      float a=atan(p.y,p.x), r=length(p);
      float w=texture(wave,vec2(fract(a/6.2831+.5),.25)).r, w2=texture(wave,vec2(fract(a/6.2831+.5),.75)).r;
      float R=.17+.10*bass, d=abs(r-R-w*.20*gain), d2=abs(r-R*1.9-w2*.16*gain);
      vec3 ink=hsv(t*.027+a*.05+hueShift,.72,1.);
      c+=ink*smoothstep(.013,.0,d)*(.10+mid*.55)*.55; c+=hsv(t*.027+.45+hueShift,.8,1.)*smoothstep(.010,.0,d2)*(.06+high*.6)*.55;
      float f=texture(spec,vec2(abs(p.x)*.7,.5)).r; c+=hsv(hueShift+.6+p.x*.3,.8,1.)*smoothstep(.010,.0,abs(abs(p.y)-.46+f*.12))*f*.22;
      c+=ink*beat*.03*(1.-calm)*smoothstep(.5,.0,r);
      o=vec4(min(c,vec3(1.15)),1.);
    }`,
  spectrum: `void main(){
      float n=40., x=(u.x-.05)/.9, i=floor(x*n), fx=fract(x*n); vec3 c=vec3(.003,.004,.010)*(1.+.4*u.y);
      if(x>0.&&x<1.){
        float v=texture(spec,vec2((i+.5)/n,.25)).r, pk=texture(spec,vec2((i+.5)/n,.75)).r;
        float y=(u.y-.12)/.76, seg=floor(y*26.)/26.; float cell=step(.10,fx)*step(fx,.90)*step(.22,fract(y*26.))*step(0.,y)*step(y,1.);
        vec3 k=mix(mix(vec3(.10,.95,.75),vec3(1.,.82,.25),smoothstep(.35,.7,seg)),vec3(1.,.22,.16),smoothstep(.72,.92,seg));
        c+=k*cell*(step(seg,v-.02)*1.05+.014); c+=k*1.3*cell*step(abs(seg-floor(pk*26.)/26.),.001)*step(.03,pk);
        float yr=(.12-u.y)/.12; if(yr>0.&&yr<1.) c+=k*.13*step(yr*.5,v)*step(.10,fx)*step(fx,.90)*(1.-yr);
      }
      o=vec4(c,1.); }`,
  waterfall: `
      vec3 heat(float v){ return clamp(vec3(v*2.6-.55, v*2.3-1.15, .16+v*1.5-3.2*max(0.,v-.42)+3.6*max(0.,v-.8)),0.,1.2); }
      void main(){
        vec2 p=vec2((u.x-.07)/.88,(u.y-.10)/.82); vec3 c=vec3(.01,.012,.02);
        if(p.x>0.&&p.x<1.&&p.y>0.&&p.y<1.){ float v=texture(fall,vec2(p.y,fract(head-(1.-p.x)*.995))).r; c=heat(v)*1.05; c+=vec3(.5,.9,1.)*smoothstep(.996,1.,p.x)*.5; }
        c+=vec3(.4,.8,.9)*.18*step(.985,fract(p.y*8.))*step(p.x,0.)*step(-.02,p.x);
        o=vec4(c,1.); }`,
  vu: `float dial(vec2 p,float v,out vec3 c){
        c=mix(vec3(.93,.80,.52),vec3(.55,.32,.12),smoothstep(.1,.75,length(p-vec2(0.,-.1)))); vec2 q=p-vec2(0.,-.36); float r=length(q),a=atan(q.x,q.y);
        float am=.80; float arc=smoothstep(.006,.003,abs(r-.56))*step(abs(a),am); vec3 ink=a>.42?vec3(.75,.10,.06):vec3(.10,.07,.04);
        c=mix(c,ink,arc); if(a>.42&&a<am) c=mix(c,vec3(.75,.10,.06),smoothstep(.016,.012,abs(r-.575)));
        for(int i=0;i<11;i++){ float ta=mix(-am,am,float(i)/10.); vec2 d=vec2(sin(ta),cos(ta)); float s=abs(dot(q,vec2(d.y,-d.x))), l=dot(q,d); c=mix(c,ta>.42?vec3(.75,.10,.06):vec3(.10,.07,.04),smoothstep(.005,.003,s)*step(.56,l)*step(l,.62)); }
        float na=mix(-am,am,clamp(v,0.,1.05)); vec2 d=vec2(sin(na),cos(na)); float s=abs(dot(q,vec2(d.y,-d.x))), l=dot(q,d);
        c*=1.-.35*smoothstep(.022,.004,abs(dot(q-vec2(.012,-.012),vec2(d.y,-d.x))))*step(0.,l)*step(l,.60);
        c=mix(c,vec3(.05,.03,.02),smoothstep(.0055,.003,s)*step(0.,l)*step(l,.61)); c=mix(c,vec3(.06,.05,.05),smoothstep(.085,.08,r));
        return 1.; }
      void main(){ vec2 p=(u-.5)*vec2(res.x/res.y,1.); vec3 c=vec3(.02,.018,.016); vec2 q=vec2(abs(p.x)-.333,p.y+.02); vec2 b=abs(q)-vec2(.305,.36); float m=smoothstep(.004,.0,length(max(b,0.))-.02);
        vec3 f; dial(vec2(p.x-(p.x>0.?.333:-.333),p.y+.02)*1.05,p.x>0.?levelR:level,f); c=mix(c,f*f*(.30+.16*smoothstep(-.5,.2,p.y)),m); o=vec4(c,1.); }`,
  // pantalla azul de vídeo cuando no suena nada
  idle: `void main(){ vec3 c=vec3(.008,.022,.24)*(1.+.05*sin(u.y*8.+t*.6)); o=vec4(c,1.); }`
}

/** Mezcla final: canal, nieve al cambiar y rótulos. */
const OUT = `uniform sampler2D pic; uniform float snow, osdA, blue; void main(){ vec3 c=texture(pic,u).rgb; float n=h21(floor(u*vec2(480.,360.))+fract(t*7.)*71.); float roll=smoothstep(.0,.3,fract(u.y*1.2+t*1.7))*.4+.6;
  c=mix(c,vec3(n*.62*roll),snow); vec4 k=texture(osd,u); c=mix(c,k.rgb*1.15,k.a*osdA); o=vec4(c,1.); }`

export class Television {
  channel = 0
  readonly power = new Spring(0, 2.2, 0.9)
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private quad = new Mesh(new PlaneGeometry(2, 2))
  private scene = new Scene()
  private beamScene = new Scene()
  private beam: LineSegments
  private mats: Record<string, ShaderMaterial> = {}
  private u: Record<string, { value: any }>
  private rt: [WebGLRenderTarget, WebGLRenderTarget]
  private final: WebGLRenderTarget
  private tiny: WebGLRenderTarget
  private wave: DataTexture; private spec: DataTexture; private fall: DataTexture
  private L = new Float32Array(4096); private R = new Float32Array(4096)
  private F = new Float32Array(2048); private F2 = new Float32Array(2048)
  private peaks = new Float32Array(BINS); private bars = new Float32Array(BINS)
  private osd: { g: CanvasRenderingContext2D; tex: CanvasTexture }
  private osdUntil = 0
  private snow = 0
  private needle = [new Spring(0, 1.5, 0.7), new Spring(0, 1.5, 0.7)]
  private env = { bass: 0, mid: 0, high: 0, avg: 0 }
  private presetT = 0
  private glowBuf = new Uint8Array(8 * 8 * 4)
  private reading = false
  private glow = new Color()
  private glowTo = new Color()
  private acc = 0
  private screen: MeshPhysicalMaterial
  private knobs: { ch: Object3D; color: Object3D; gain: Object3D }
  private knobS = new Spring(0, 6, 0.6)
  private osdKey = ''
  gain = 0.5; hue = 0
  fps = 60
  t: (k: string) => string = (k) => k

  constructor(private room: Room, private engine: Engine, private player: Player, private light: Lighting, private settings: () => Settings) {
    const rt = (w: number, h: number, type: typeof HalfFloatType | typeof UnsignedByteType = HalfFloatType) => new WebGLRenderTarget(w, h, { type, minFilter: LinearFilter, magFilter: LinearFilter, depthBuffer: false })
    this.rt = [rt(W, H), rt(W, H)]
    this.final = rt(W, H)
    this.final.texture.generateMipmaps = true; this.final.texture.minFilter = LinearMipmapLinearFilter; this.final.texture.anisotropy = 4
    this.tiny = rt(8, 8, UnsignedByteType)
    const data = (w: number, h: number) => { const t = new DataTexture(new Float32Array(w * h), w, h, RedFormat, FloatType); t.minFilter = t.magFilter = LinearFilter; t.needsUpdate = true; return t }
    this.wave = data(N, 2); this.spec = data(BINS, 2)
    this.fall = new DataTexture(new Uint8Array(BINS * 512), BINS, 512, RedFormat, UnsignedByteType)
    this.fall.minFilter = LinearFilter; this.fall.magFilter = LinearFilter; this.fall.wrapT = RepeatWrapping; this.fall.needsUpdate = true
    const [oc, og] = canvas(960, 720)
    this.osd = { g: og, tex: new CanvasTexture(oc) }
    this.u = {
      prev: { value: null }, wave: { value: this.wave }, spec: { value: this.spec }, fall: { value: this.fall }, osd: { value: this.osd.tex }, pic: { value: null },
      t: { value: 0 }, dt: { value: 0.016 }, head: { value: 0 }, gain: { value: 1 }, hueShift: { value: 0 }, bass: { value: 0 }, mid: { value: 0 }, high: { value: 0 }, calm: { value: 0 }, beat: { value: 0 },
      preset: { value: 0 }, mixp: { value: 0 }, level: { value: 0 }, levelR: { value: 0 }, res: { value: new Vector2(W, H) }, keep: { value: 0.9 }, snow: { value: 0 }, osdA: { value: 0 }, blue: { value: 0 }
    }
    for (const [k, f] of Object.entries({ ...FRAG, out: OUT })) this.mats[k] = new ShaderMaterial({ glslVersion: GLSL3, vertexShader: VERT, fragmentShader: `${HEAD}\n${f}`, uniforms: this.u, depthTest: false, depthWrite: false })
    this.quad.frustumCulled = false
    this.scene.add(this.quad)

    // haz de electrones: cuanto más rápido barre, menos brilla
    const g = new BufferGeometry()
    g.setAttribute('position', new BufferAttribute(new Float32Array((N - 1) * 6), 3).setUsage(DynamicDrawUsage))
    g.setAttribute('glow', new BufferAttribute(new Float32Array((N - 1) * 2), 1).setUsage(DynamicDrawUsage))
    this.beam = new LineSegments(g, new ShaderMaterial({
      uniforms: { c: { value: new Color(0.25, 1, 0.45) }, off: { value: new Vector2() } }, transparent: true, blending: AdditiveBlending, depthTest: false,
      vertexShader: 'attribute float glow; varying float g; uniform vec2 off; void main(){ g=glow; gl_Position=vec4(position.xy+off,0.,1.); }', fragmentShader: 'uniform vec3 c; varying float g; void main(){ gl_FragColor=vec4(c*g,1.); }'
    }))
    this.beam.frustumCulled = false
    this.beamScene.add(this.beam)

    const mesh = room.mesh('tv_screen')
    this.screen = new MeshPhysicalMaterial({ color: 0x0a0c0c, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveMap: this.final.texture, emissiveIntensity: 2.1, envMapIntensity: 0.26 })
    const cu = { uT: this.u.t, uP: { value: 0 }, uClose: { value: 0 } }
    this.closeU = cu.uClose; this.powerU = cu.uP
    this.screen.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, cu)
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', NO_POINTS)
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uT, uP, uClose;').replace('#include <emissivemap_fragment>', /* glsl */ `
        vec2 q = vec2(vEmissiveMapUv.x, 1.0 - vEmissiveMapUv.y);
        // encendido: el haz se abre desde una línea
        float open = smoothstep(0.0, 1.0, uP); vec2 z = vec2(mix(0.02, 1.0, smoothstep(0.0, 0.5, uP)), mix(0.004, 1.0, smoothstep(0.35, 1.0, uP)));
        vec2 r = (q - 0.5) / z * 1.035 + 0.5; float ins = step(0.0, r.x) * step(r.x, 1.0) * step(0.0, r.y) * step(r.y, 1.0);
        vec2 d = q - 0.5; float ab = 0.0016 + 0.004 * dot(d, d);
        vec3 pic = vec3(texture2D(emissiveMap, r + vec2(ab, 0.0)).r, texture2D(emissiveMap, r).g, texture2D(emissiveMap, r - vec2(ab, 0.0)).b);
        float px = fwidth(q.y) * 480.0; float vis = 1.0 - smoothstep(0.35, 1.1, px);
        float scan = mix(1.0, 0.72 + 0.28 * cos(q.y * 480.0 * 6.28318), vis);
        float mx = q.x * 640.0; vec3 mask = mix(vec3(1.0), 0.78 + 0.34 * cos((mx + vec3(0.0, 0.333, 0.666)) * 6.28318), vis * 0.85);
        float hum = 1.0 + 0.018 * sin(q.y * 9.0 - uT * 3.1);
        float vg = 1.0 - 1.1 * pow(length(d * vec2(1.0, 0.95)) * 1.18, 4.0);
        totalEmissiveRadiance *= pic * ins * scan * mask * hum * max(vg, 0.0) * mix(3.0, 1.0, open) * step(0.004, uP);`)
    }
    mesh.material = this.screen
    this.knobs = { ch: room.get('tv_ch'), color: room.get('tv_color'), gain: room.get('tv_gain') }
  }
  private closeU: { value: number }; private powerU: { value: number }

  get on() { return this.power.target > 0.5 }
  turn(on: boolean) { if (on === this.on) return; this.power.target = on ? 1 : 0; this.power.freq = on ? 1.3 : 3.2; this.engine.foley.play(on ? 'tvOn' : 'tvOff'); if (on) this.label() }
  tune(ch: number, quiet = false) {
    const n = CHANNELS.length
    ch = ((ch % n) + n) % n
    if (ch === this.channel && !quiet) return
    this.channel = ch
    if (!quiet) { this.engine.foley.play('channel'); this.snow = this.settings().calmLights ? 0.25 : 1; this.label() }
    for (const r of this.rt) this.clear = r ? 2 : 0
  }
  private clear = 2
  private label() { this.osdUntil = this.u.t.value + 3; this.osdKey = '' }

  bind(hands: Hands, place: () => Place, go: (p: Place) => void, t: (k: string) => string, set: (p: Partial<Settings>) => void) {
    this.t = t
    const near = () => place() === 'tv', body = ['tv_shell', 'tv_face', 'tv_screen', 'tv_panel', 'tv_antenna'].map((n) => this.room.get(n))
    hands.add({ on: body, when: () => !near() && place() !== 'bench' && place() !== 'deck', label: () => t('go.tv'), up: (_g, tap) => { if (tap) { go('tv'); this.turn(true) } }, hover: (o) => o && this.engine.foley.play('tick', 0.4) })
    hands.add({ on: this.room.get('tv_power'), when: () => near() || place() === 'room', priority: 2, label: () => t(this.on ? 'tv.off' : 'tv.on'), up: () => this.turn(!this.on) })
    hands.add({ on: this.knobs.ch, when: near, priority: 2, label: () => `${t('tv.channel')} ${this.channel + 1} · ${t('viz.' + CHANNELS[this.channel])}`, up: (g) => { this.tune(this.channel + (g.button === 2 || g.shift ? -1 : 1)); set({ channel: this.channel }) }, wheel: (d) => { if (Math.abs(d) > 20) { this.tune(this.channel + Math.sign(d)); set({ channel: this.channel }) } } })
    for (const [n, k] of [['color', 'hue'], ['gain', 'gain']] as const) {
      let from = 0
      hands.add({ on: this.knobs[n], when: near, priority: 2, cursor: 'grab', label: () => t('tv.' + n), down: () => { from = this[k] }, drag: (g) => { this[k] = clamp(from + (g.tx - g.ty) / 300) }, wheel: (d) => { this[k] = clamp(this[k] - d / 2000) } })
    }
    hands.add({ on: this.room.get('tv_screen'), when: near, cursor: 'default', double: () => this.onZoom?.() })
  }
  onZoom: (() => void) | null = null

  private sample(dt: number) {
    const e = this.engine, u = this.u
    e.left.getFloatTimeDomainData(this.L); e.right.getFloatTimeDomainData(this.R)
    // disparo: arranca la traza en un cruce ascendente para que no baile
    let o = 0
    for (let i = 1; i < 2000; i++) if (this.L[i - 1] <= 0 && this.L[i] > 0) { o = i; break }
    this.trig = o
    const w = this.wave.image.data as unknown as Float32Array
    for (let i = 0; i < N; i++) { const win = Math.sin((i / (N - 1)) * Math.PI) ** 0.25; w[i] = this.L[i * 2 + 900] * win; w[N + i] = this.R[i * 2 + 900] * win }
    this.wave.needsUpdate = true
    e.left.getFloatFrequencyData(this.F); e.right.getFloatFrequencyData(this.F2)
    // el silencio digital llega como -Infinity y contaminaría todo con NaN
    for (let i = 0; i < 2048; i++) { if (!(this.F[i] > -160)) this.F[i] = -160; if (!(this.F2[i] > -160)) this.F2[i] = -160 }
    const sr = e.ctx.sampleRate, s = this.spec.image.data as unknown as Float32Array, f = this.fall.image.data as unknown as Uint8Array, row = Math.floor(u.head.value * 512) % 512
    let b = 0, m = 0, h = 0
    for (let i = 0; i < BINS; i++) {
      // eje logarítmico de 32 Hz a 16 kHz
      const f0 = 32 * 2 ** ((i / BINS) * 9), f1 = 32 * 2 ** (((i + 1) / BINS) * 9), k0 = (f0 / sr) * 4096, k1 = Math.max(k0 + 0.01, (f1 / sr) * 4096)
      let v = -120
      if (k1 - k0 < 1) { const a = Math.floor(k0), x = k0 - a; v = Math.max(this.F[a] + (this.F[a + 1] - this.F[a]) * x, this.F2[a] + (this.F2[a + 1] - this.F2[a]) * x) }
      else for (let k = Math.floor(k0); k <= k1 && k < 2048; k++) v = Math.max(v, this.F[k], this.F2[k])
      const n = clamp((v + 82 + (i / BINS) * 16) / 66) * (0.7 + this.gain * 0.6)
      this.bars[i] += (n - this.bars[i]) * (n > this.bars[i] ? 0.7 : 1 - Math.exp(-dt * 7))
      this.peaks[i] = Math.max(this.bars[i], this.peaks[i] - dt * 0.28)
      s[i] = this.bars[i]; s[BINS + i] = this.peaks[i]
      f[row * BINS + i] = clamp(n) * 255
      if (i < 60) b += n; else if (i < 160) m += n; else h += n
    }
    this.spec.needsUpdate = true; this.fall.needsUpdate = true
    const v = this.env, k = 1 - Math.exp(-dt * 10)
    v.avg += (b / 60 - v.avg) * (1 - Math.exp(-dt * 1.2))
    v.bass += (b / 60 - v.bass) * k; v.mid += (m / 100 - v.mid) * k; v.high += (h / 96 - v.high) * k
    u.bass.value = v.bass; u.mid.value = v.mid; u.high.value = v.high
    u.beat.value = clamp((b / 60 - v.avg) * 4)
  }
  private trig = 0

  private trace(xy: boolean) {
    const p = this.beam.geometry.attributes.position.array as Float32Array, g = this.beam.geometry.attributes.glow.array as Float32Array
    const G = 0.35 + this.gain * 1.5, at = (i: number): [number, number] => {
      if (xy) { const l = this.L[i * 2], r = this.R[i * 2], a = G * 0.95; return [((l - r) * 0.7071 * a * 720) / 960 * 1.2, (l + r) * 0.7071 * a] }
      return [(i / (N - 1)) * 1.84 - 0.92, ((this.L[this.trig + i * 2 - 0] ?? 0) + (this.R[this.trig + i * 2] ?? 0)) * 0.5 * G]
    }
    let [x, y] = at(0)
    for (let i = 0; i < N - 1; i++) {
      const [a, b] = at(i + 1), d = Math.hypot(a - x, b - y), e = Math.min(1.5, (xy ? 0.010 : 0.0062) / (d + 0.0022))
      p.set([x, y, 0, a, b, 0], i * 6); g[i * 2] = g[i * 2 + 1] = e * (xy ? 0.5 : 0.8)
      x = a; y = b
    }
    this.beam.geometry.attributes.position.needsUpdate = this.beam.geometry.attributes.glow.needsUpdate = true
  }

  private pass(gl: WebGLRenderer, m: ShaderMaterial, to: WebGLRenderTarget) { this.quad.material = m; gl.setRenderTarget(to); gl.render(this.scene, this.cam) }

  update(dt: number, gl: WebGLRenderer, watched: boolean) {
    const P = this.power.step(dt), u = this.u
    this.knobS.target = this.channel * 60
    this.knobs.ch.rotation.z = -((this.knobS.step(dt) - 150) * Math.PI) / 180
    this.knobs.color.rotation.z = -(this.hue - 0.5) * 4.6; this.knobs.gain.rotation.z = -(this.gain - 0.5) * 4.6
    this.powerU.value = clamp(P)
    this.glow.lerp(this.glowTo, 1 - Math.exp(-dt * 8))
    this.light.tvGlow.copy(this.glow).multiplyScalar(clamp(P))
    if (P < 0.01 && !this.on) { this.glowTo.setRGB(0, 0, 0); return }
    this.acc += dt
    const lim = 1 / (watched ? this.fps : 30)
    if (this.acc < lim - 0.003) return
    const d = Math.min(0.1, this.acc)
    this.acc = 0
    u.t.value += d; u.dt.value = d
    const calm = this.settings().calmLights ? 1 : 0
    u.calm.value = calm; u.hueShift.value = this.hue; u.gain.value = 0.5 + this.gain * 1.6
    const live = ['play', 'cue', 'review'].includes(this.player.motion), ch = CHANNELS[this.channel]
    u.head.value = (u.head.value + d * 0.10) % 1
    this.sample(d)
    ;[this.engine.level.l, this.engine.level.r].forEach((v, i) => { this.needle[i].target = live && v > 1e-5 ? clamp(10 ** ((20 * Math.log10(v) + 15) / 20) / 10 ** (3 / 20), 0, 1.05) : 0; const q = this.needle[i].step(d); if (i) u.levelR.value = q; else u.level.value = q })

    const old = gl.getRenderTarget(), auto = gl.autoClear, [a, b] = this.rt
    if (this.clear) { this.clear = 0; for (const r of this.rt) { gl.setRenderTarget(r); gl.clear() } }
    gl.autoClear = false
    let pic = a
    if (!live && this.player.motion !== 'seek') { this.pass(gl, this.mats.idle, a) }
    else if (ch === 'scope' || ch === 'vector') {
      u.prev.value = b.texture; u.keep.value = Math.exp(-d * (ch === 'vector' ? 9 : 20))
      this.pass(gl, this.mats.fade, a)
      this.trace(ch === 'vector')
      const m = this.beam.material as ShaderMaterial
      m.uniforms.c.value.setHSL((ch === 'vector' ? 0.52 : 0.37) + this.hue, 0.95, 0.5)
      gl.setRenderTarget(a)
      for (const [x, y] of [[0, 0], [1 / W, 0], [0, 1.4 / H], [1 / W, 1.4 / H], [0, 2.8 / H], [2 / W, 0]]) { m.uniforms.off.value.set(x * 1.4, y); gl.render(this.beamScene, this.cam) }
    } else if (ch === 'trip') {
      this.presetT += d
      const len = calm ? 34 : 20, k = this.presetT / len
      u.preset.value = Math.floor(k) % 4; u.mixp.value = clamp((k % 1) * 6 - 5)
      u.prev.value = b.texture
      this.pass(gl, this.mats.trip, a)
    } else this.pass(gl, this.mats[ch], a)
    this.snow = Math.max(0, this.snow - d * 2.6)
    u.snow.value = this.snow
    this.drawOsd(live)
    u.osdA.value = 1
    u.pic.value = pic.texture
    this.pass(gl, this.mats.out, this.final)
    this.rt = [b, a]
    if (!this.reading) {
      this.reading = true
      u.pic.value = this.final.texture
      const s = u.snow.value; u.snow.value = 0; u.osdA.value = 0
      this.pass(gl, this.mats.out, this.tiny)
      u.snow.value = s
      void gl.readRenderTargetPixelsAsync(this.tiny, 0, 0, 8, 8, this.glowBuf).then(() => {
        let r = 0, g = 0, bb = 0
        for (let i = 0; i < 256; i += 4) { r += this.glowBuf[i]; g += this.glowBuf[i + 1]; bb += this.glowBuf[i + 2] }
        const q = 1 / (64 * 255) * 2.4, cap = calm ? 0.6 : 1.4
        this.glowTo.setRGB(Math.min(cap, r * q), Math.min(cap, g * q), Math.min(cap, bb * q))
        setTimeout(() => { this.reading = false }, 60)
      }).catch(() => { this.reading = false })
    }
    gl.setRenderTarget(old)
    gl.autoClear = auto
  }

  private drawOsd(live: boolean) {
    const show = this.u.t.value < this.osdUntil, p = this.player, tape = p.tape
    const key = live ? (show ? `c${this.channel}` : '-') : `i${p.motion}${tape?.id}${show}${Math.floor(this.u.t.value * 1.5) % 2}`
    if (key === this.osdKey) return
    this.osdKey = key
    const { g, tex } = this.osd
    g.clearRect(0, 0, 960, 720)
    const w = (s: string, x: number, y: number, z: number, c = '#c9ffd0', al: CanvasTextAlign = 'left') => { (g as any).fontStretch = 'normal'; g.font = `800 ${z}px ${FONTS.archivo.css}`; g.textAlign = al; g.lineWidth = z * 0.16; g.lineJoin = 'round'; g.strokeStyle = 'rgba(0,0,0,.75)'; g.strokeText(s, x, y); g.fillStyle = c; g.fillText(s, x, y) }
    if (show) { w(`CH ${this.channel + 1}`, 62, 104, 70, '#b9ffbf'); w(this.t('viz.' + CHANNELS[this.channel]).toUpperCase(), 64, 158, 38, '#b9ffbf') }
    if (!live && !show) {
      const blink = Math.floor(this.u.t.value * 1.5) % 2
      w(p.motion === 'ff' ? 'FF ▶▶' : p.motion === 'rew' ? 'REW ◀◀' : p.motion === 'pause' ? 'PAUSE ❚❚' : 'STOP ■', 62, 104, 58, '#f4f4f4')
      if (tape) { w(tape.title.slice(0, 30), 62, 600, 50, '#f4f4f4'); w(tape.artist.slice(0, 36), 62, 652, 36, '#dfe6ff') } else if (blink) w(this.t('viz.notape'), 480, 380, 52, '#f4f4f4', 'center')
    }
    tex.needsUpdate = true
  }
}
