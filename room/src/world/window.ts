import { BoxGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, ShaderMaterial, Vector3, Quaternion, Euler } from 'three'
import { rng } from '../core/random'
import { canvas, fromCanvas } from './textures'
import type { Lighting } from './lighting'

const X0 = 8.6, X1 = 14.2, Y0 = 3.1, Y1 = 10.6, Z = -2.7

/** Máscaras de la ciudad: r cercanía del edificio, g ventanas encendidas, b antenas y luces rojas. */
function cityMask() {
  const W = 1024, H = 1024
  const [c, g] = canvas(W, H)
  const r = rng(1986)
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H)
  for (let layer = 0; layer < 3; layer++) {
    let x = -30
    while (x < W) {
      const w = 60 + r() * (90 + layer * 50)
      const h = H * (0.34 - layer * 0.085) + r() * H * (0.22 - layer * 0.04)
      const v = [70, 140, 235][layer]
      g.fillStyle = `rgb(${v},0,0)`
      g.fillRect(x, H - h, w, h)
      if (r() > 0.6) g.fillRect(x + w * 0.2, H - h - 14, w * 0.35, 14)
      if (r() > 0.7) { g.fillRect(x + w * 0.5, H - h - 60, 2.5, 60); g.fillStyle = `rgb(${v},0,255)`; g.beginPath(); g.arc(x + w * 0.5 + 1, H - h - 60, 3, 0, 7); g.fill() }
      const cw = 9 + layer * 4, ch = 12 + layer * 5
      for (let yy = H - h + 12; yy < H - 8; yy += ch * 1.55) for (let xx = x + 7; xx < x + w - cw; xx += cw * 1.6) {
        if (r() > 0.74) { g.fillStyle = `rgb(${v},${90 + Math.floor(r() * 165)},0)`; g.fillRect(xx, yy, cw * 0.8, ch * 0.75) }
      }
      x += w + (r() > 0.6 ? r() * 30 : 0)
    }
  }
  return fromCanvas(c, false)
}

export class Window {
  readonly group = new Group()
  private sky: ShaderMaterial
  private slats: InstancedMesh
  private slatMat = new MeshStandardMaterial({ color: 0xcfc6b2, roughness: 0.55 })
  /** 0 bajada, 1 recogida arriba. */
  raise = 0.55
  private shown = -1
  private tilt = -1
  rain = 0

  constructor(private light: Lighting) {
    this.sky = new ShaderMaterial({
      uniforms: { mask: { value: cityMask() }, zenith: { value: new Color() }, horizon: { value: new Color() }, stars: { value: 0 }, city: { value: 0 }, t: { value: 0 }, rain: { value: 0 }, gain: { value: 1 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vW; void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }',
      fragmentShader: /* glsl */ `
        uniform sampler2D mask; uniform vec3 zenith, horizon; uniform float stars, city, t, rain, gain; varying vec2 vUv;
        float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
        void main(){
          float y = vUv.y;
          vec3 col = mix(horizon*1.15, zenith, smoothstep(.18,.95,y));
          vec2 g = vUv*vec2(150.,150.); vec2 id=floor(g); float s=h21(id);
          float st = step(.992,s)*smoothstep(.45,.0,length(fract(g)-.5))*(.6+.4*sin(t*2.+s*90.));
          col += st*stars*vec3(.8,.9,1.)*smoothstep(.35,.7,y);
          vec2 m = (vUv-vec2(.70,.80))*vec2(1.,1.);
          float moon = smoothstep(.034,.030,length(m)); float bite=smoothstep(.034,.028,length(m-vec2(.014,.008)));
          col = mix(col, vec3(1.,.96,.86)*1.6, moon*(1.-bite)*stars);
          col += vec3(.5,.55,.7)*.12*stars*exp(-length(m)*9.);
          vec4 k = texture2D(mask, vUv);
          if (k.r>.02) {
            float near = k.r;
            vec3 b = mix(horizon*.55+zenith*.25, horizon*.06+vec3(.004,.006,.012), smoothstep(.2,.95,near));
            vec3 w = mix(vec3(1.,.62,.28), vec3(.75,.88,1.), step(.8,fract(k.g*7.3)));
            b += w*k.g*city*1.15*step(.2,k.g);
            b += vec3(1.,.08,.03)*step(.5,k.b)*city*2.*step(.0,sin(t*1.8));
            col = b;
          }
          gl_FragColor = vec4(col*gain, 1.);
        }`
    })
    const p = new Mesh(new PlaneGeometry(13, 13), this.sky)
    p.position.set((X0 + X1) / 2 + 0.4, 6.4, -9)
    this.group.add(p)

    const n = 30
    this.slats = new InstancedMesh(new BoxGeometry(X1 - X0 - 0.12, 0.018, 0.25), this.slatMat, n + 2)
    this.slats.castShadow = false
    this.slats.name = 'blinds'
    this.slats.frustumCulled = false
    this.group.add(this.slats)
  }

  update(dt: number, t: number) {
    const d = this.light.day, u = this.sky.uniforms
    u.zenith.value.copy(d.zenith); u.horizon.value.copy(d.horizon)
    u.stars.value = d.stars; u.city.value = d.city; u.t.value = t; u.rain.value = this.rain
    u.gain.value = 0.55 + d.si * 0.55
    this.slatMat.emissive.copy(d.horizon).lerp(d.sky, 0.5)
    this.slatMat.emissiveIntensity = 0.10 * d.si + 0.004
    const tilt = this.light.blinds.value
    if (Math.abs(tilt - this.tilt) + Math.abs(this.raise - this.shown) < 1e-3) return
    this.tilt = tilt; this.shown = this.raise
    const n = this.slats.count - 2, m = new Matrix4(), q = new Quaternion(), full = Y1 - Y0 - 0.4
    const span = full * (1 - this.raise), gap = Math.max(0.03, span / n)
    q.setFromEuler(new Euler(0.25 + tilt * 1.05, 0, 0))
    let y = Y1 - 0.42
    for (let i = 0; i < n; i++) { m.compose(new Vector3((X0 + X1) / 2, y, Z - 0.35), gap < 0.05 ? new Quaternion() : q, new Vector3(1, 1, 1)); this.slats.setMatrixAt(i, m); y -= gap }
    m.compose(new Vector3((X0 + X1) / 2, Y1 - 0.3, Z - 0.35), new Quaternion(), new Vector3(1, 14, 1.1)); this.slats.setMatrixAt(n, m)
    m.compose(new Vector3((X0 + X1) / 2, y - 0.03, Z - 0.35), new Quaternion(), new Vector3(1, 6, 0.9)); this.slats.setMatrixAt(n + 1, m)
    this.slats.instanceMatrix.needsUpdate = true
    this.slats.computeBoundingSphere()
  }
}
