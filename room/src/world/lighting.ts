import { CanvasTexture, Color, Group as Group3, Object3D, PointLight, SpotLight, Vector3 } from 'three'
import { Spring, lerp, smooth } from '../core/motion'
import { canvas, fromCanvas } from './textures'
import { GROUPS, Group, lm } from './materials'

interface LightFile { scale: Record<Group, Record<'arch' | 'furn', number>>; lights: Record<Group, { at: number[]; to: number[]; angle: number }> }

/** Claves del día: color e intensidad del cielo y del sol a cada hora. */
const DAY: { h: number; sky: number; si: number; sun: number; ui: number; zenith: number; horizon: number; stars: number; city: number }[] = [
  { h: 0,    sky: 0x5b78b8, si: 0.16, sun: 0x8fa8e8, ui: 0.05, zenith: 0x070b1c, horizon: 0x1b2442, stars: 1,   city: 1 },
  { h: 5.5,  sky: 0x6a7fc0, si: 0.20, sun: 0x8fa8e8, ui: 0.03, zenith: 0x0c1430, horizon: 0x3c3a5e, stars: 0.6, city: 0.7 },
  { h: 7.2,  sky: 0xd9a8a0, si: 0.7,  sun: 0xff9a5c, ui: 0.45, zenith: 0x4a6aa5, horizon: 0xf0a585, stars: 0,   city: 0.25 },
  { h: 9.5,  sky: 0xcfe0f2, si: 1.7,  sun: 0xffe2b8, ui: 0.8,  zenith: 0x5f97d6, horizon: 0xcfe0ea, stars: 0,   city: 0 },
  { h: 14,   sky: 0xd6e6f5, si: 2.0,  sun: 0xfff0d8, ui: 0.7,  zenith: 0x5592d8, horizon: 0xc9dfee, stars: 0,   city: 0 },
  { h: 18,   sky: 0xf0c9a0, si: 1.3,  sun: 0xffb464, ui: 1.25, zenith: 0x5c83b8, horizon: 0xf6c98c, stars: 0,   city: 0.05 },
  { h: 19.6, sky: 0xe8957a, si: 0.75, sun: 0xff7a34, ui: 1.15, zenith: 0x34457e, horizon: 0xf08a58, stars: 0.05, city: 0.45 },
  { h: 21,   sky: 0x6f78c0, si: 0.34, sun: 0xb08cd0, ui: 0.05, zenith: 0x141b40, horizon: 0x55467c, stars: 0.4, city: 1 },
  { h: 24,   sky: 0x5b78b8, si: 0.16, sun: 0x8fa8e8, ui: 0.05, zenith: 0x070b1c, horizon: 0x1b2442, stars: 1,   city: 1 }
]

function sampleDay(h: number) {
  h = ((h % 24) + 24) % 24
  let i = 0
  while (i < DAY.length - 2 && DAY[i + 1].h <= h) i++
  const a = DAY[i], b = DAY[i + 1], t = smooth((h - a.h) / (b.h - a.h))
  const c = (x: number, y: number) => new Color(x).lerp(new Color(y), t)
  return { sky: c(a.sky, b.sky), si: lerp(a.si, b.si, t), sun: c(a.sun, b.sun), ui: lerp(a.ui, b.ui, t), zenith: c(a.zenith, b.zenith), horizon: c(a.horizon, b.horizon), stars: lerp(a.stars, b.stars, t), city: lerp(a.city, b.city, t) }
}
export type DaySample = ReturnType<typeof sampleDay>

/** Sombra proyectada por la otra ventana (la que queda detrás de quien mira): cruceta y persiana. */
function blindsCookie() {
  const [c, g] = canvas(1024, 1024)
  const draw = (tilt: number) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, 1024, 1024)
    const m = 1024 * (0.5 - 0.5 / Math.SQRT2) + 24
    const s = 1024 - m * 2
    g.save(); g.filter = 'blur(3px)'
    g.fillStyle = '#fff'; g.fillRect(m, m, s, s)
    g.fillStyle = '#000'
    const n = 17
    for (let i = 0; i < n; i++) g.fillRect(m - 10, m + (i / n) * s, s + 20, (s / n) * (0.42 + tilt * 0.56))
    g.fillRect(512 - 11, m, 22, s)
    g.fillRect(m, m + s * 0.5 - 9, s, 18)
    // los cordones
    g.globalAlpha = 0.5; g.fillRect(m + s * 0.2, m, 3, s); g.fillRect(m + s * 0.8, m, 3, s); g.globalAlpha = 1
    g.restore()
  }
  draw(0)
  const t: CanvasTexture = fromCanvas(c, true)
  return { texture: t, draw: (tilt: number) => { draw(tilt); t.needsUpdate = true } }
}

export class Lighting {
  readonly group = new Group3()
  readonly lamp = new Spring(1, 6, 1)
  readonly rack = new Spring(1, 5, 1)
  readonly ambient = new Spring(0.35, 2, 1)
  readonly blinds = new Spring(0.15, 1.6, 1)
  readonly tvGlow = new Color(0, 0, 0)
  readonly meterGlow = new Color(0, 0, 0)
  /** Hora de escena en [0, 24). */
  hour = 20
  private shownHour = new Spring(20, 0.35, 1)
  day = sampleDay(20)
  readonly spot = new SpotLight(0xffb978, 0, 0, 0.93, 0.55, 2)
  readonly sun = new SpotLight(0xffa050, 0, 0, 0.45, 0.1, 2)
  private rackPts: PointLight[] = []
  private tvPt = new PointLight(0xffffff, 0, 0, 2)
  /** Luz de lectura sobre lo que se tiene en la mano; el resto del cuarto se atenúa. */
  readonly handPt = new PointLight(0xffe6cc, 0, 7, 1.6)
  readonly hush = new Spring(0, 1.1, 1)
  private skyPt = new PointLight(0xffffff, 0, 0, 2)
  private meterPt = new PointLight(0xffc890, 0, 6, 2)
  private cookie = blindsCookie()
  private lastTilt = -1
  /** Aumenta con cada cambio visible, para saber cuándo refrescar reflejos. */
  version = 0
  private sig = ''

  constructor(private data: LightFile) {
    const L = data.lights
    const place = (o: Object3D, p: number[]) => o.position.fromArray(p)
    place(this.spot, L.lamp.at)
    place(this.spot.target, L.lamp.to)
    this.spot.castShadow = true
    this.spot.shadow.mapSize.set(2048, 2048)
    this.spot.shadow.radius = 5
    this.spot.shadow.bias = -0.0006
    this.spot.shadow.normalBias = 0.012
    this.spot.shadow.camera.near = 1.2
    this.spot.shadow.camera.far = 24
    place(this.sun, L.sun.at)
    place(this.sun.target, L.sun.to)
    this.sun.angle = Math.atan(Math.tan((L.sun.angle * Math.PI) / 180) * Math.SQRT2)
    this.sun.map = this.cookie.texture
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.radius = 2.5
    this.sun.shadow.bias = -0.0004
    this.sun.shadow.normalBias = 0.02
    this.sun.shadow.camera.near = 6
    this.sun.shadow.camera.far = 60
    for (const x of [-4.4, -0.8]) { const p = new PointLight(0xffd9a0, 0, 0, 2); p.position.set(x, 9.0, -0.75); this.rackPts.push(p) }
    this.tvPt.position.set(4.39, 1.9, 1.7)
    this.skyPt.position.set(11.4, 7.2, -1.6)
    this.meterPt.position.set(-3.3, 1.0, 1.6)
    this.group.add(this.spot, this.spot.target, this.sun, this.sun.target, ...this.rackPts, this.tvPt, this.handPt, this.skyPt, this.meterPt)
  }

  setHour(h: number, instant = false) {
    // por el camino corto del reloj
    let d = ((h - this.shownHour.target) % 24 + 36) % 24 - 12
    this.shownHour.target += d
    this.hour = h
    if (instant) this.shownHour.set(this.shownHour.target)
  }

  update(dt: number) {
    const lamp = this.lamp.step(dt), rack = this.rack.step(dt), amb = this.ambient.step(dt), bl = this.blinds.step(dt), quiet = 1 - 0.62 * this.hush.step(dt)
    this.day = sampleDay(this.shownHour.step(dt))
    const d = this.day
    const tilt = Math.round(bl * 20) / 20
    if (tilt !== this.lastTilt) { this.lastTilt = tilt; this.cookie.draw(tilt) }

    const lampC = new Color(1, 0.62, 0.32), rackC = new Color(1, 0.76, 0.46), ambC = new Color(1, 0.80, 0.60)
    const LAMP = 215 * lamp * quiet, SUN = 2700 * d.ui * quiet
    this.spot.color.copy(lampC); this.spot.intensity = LAMP
    this.sun.color.copy(d.sun); this.sun.intensity = SUN
    for (const p of this.rackPts) { p.color.copy(rackC); p.intensity = 4.6 * rack * quiet }
    this.handPt.intensity = 5.5 * this.hush.value
    this.skyPt.color.copy(d.sky); this.skyPt.intensity = 7 * d.si
    this.tvPt.color.copy(this.tvGlow); this.tvPt.intensity = 7
    this.meterPt.color.copy(this.meterGlow); this.meterPt.intensity = 0.5

    const set = (g: Group, col: Color, k: number) => {
      const i = GROUPS.indexOf(g)
      for (const a of ['arch', 'furn'] as const) lm[a].c.value[i].set(col.r, col.g, col.b).multiplyScalar(k * this.data.scale[g][a])
    }
    const skyOpen = lerp(1, 0.35, bl)
    set('lamp', lampC, (Math.PI * LAMP) / 25.3)
    set('ambient', ambC, 13 * amb * quiet)
    set('rack', rackC, 2.2 * rack * quiet)
    set('sky', d.sky, 1.5 * d.si * skyOpen * quiet)
    set('sun', d.sun, ((Math.PI * SUN) / 2533) * lerp(0.5, 0.12, bl))
    set('tv', this.tvGlow, 1.1)

    const sig = [lamp, rack, amb, bl, this.shownHour.value].map((v) => v.toFixed(2)).join()
    if (sig !== this.sig) { this.sig = sig; this.version++ }
  }

  /** Dirección aproximada del brillo de la tele, para el sonido visual de los altavoces. */
  static readonly tvPos = new Vector3(4.39, 1.9, 0.4)
}
