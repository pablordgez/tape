/** Lo demás que vive en el cuarto y también se toca: flexo, persiana, reloj, caja de música, manual. */
import { CanvasTexture, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, Object3D, Quaternion, Euler, PlaneGeometry, MeshStandardMaterial, SRGBColorSpace, SphereGeometry, BoxGeometry, Group } from 'three'
import type { Settings } from '@shared/types'
import type { Hands } from '../core/hands'
import { Spring } from '../core/motion'
import type { Foley } from '../audio/foley'
import { FONTS } from '../tape/look'
import { canvas } from './textures'
import { lightmapped } from './materials'
import type { Lighting } from './lighting'
import type { Room } from './room'
import type { Place } from './views'
import type { Window } from './window'

type G = CanvasRenderingContext2D
const font = (g: G, f: keyof typeof FONTS, z: number, w?: number) => { const q = FONTS[f]; (g as any).fontStretch = q.stretch; g.font = `${w ?? q.weight} ${z}px ${q.css}` }
export const HOURS = { dawn: 7.1, day: 13, dusk: 19.3, night: 23 } as const

export interface FixtureEvents { set(p: Partial<Settings>): void; addMusic(): void; manual(): void; blank(): void; go(p: Place): void; /** Hay algo en la mano o en la mesa. */ busy(): boolean }

export class Fixtures {
  private hands3: { h: Group; m: Group; s: Group }
  private lid = new Spring(0, 1.8, 0.6)
  private bulb: MeshBasicMaterial
  private strip: MeshBasicMaterial
  lidOpen = false
  private lidHover = false
  private lastSec = -1
  private blanks: Group

  constructor(private room: Room, private light: Lighting, private win: Window, private settings: () => Settings, model: Object3D) {
    this.blanks = blankStack(model)
    room.root.add(this.blanks)
    const print = (w: number, h: number, draw: (g: G) => void) => { const [c, g] = canvas(w, h); draw(g); const t = new CanvasTexture(c); t.colorSpace = SRGBColorSpace; t.anisotropy = 12; t.flipY = false; return t }
    const skin = (n: string, t: CanvasTexture, rough: number, key: string) => { const m = new MeshStandardMaterial({ map: t, roughness: rough }); m.userData.key = key; room.mesh(n).material = lightmapped(m, 'furn') }

    skin('frame1_art', print(1128, 1600, posterOne), 0.7, 'print')
    skin('frame2_art', print(1172, 1600, posterTwo), 0.7, 'print')
    skin('manual', print(700, 1000, manualCover), 0.8, 'print')
    const mat = print(2080, 1440, cuttingMat)
    mat.repeat.set(10 / 5.2, -10 / 3.6); mat.offset.set(-8.3 / 5.2, 11.3 / 3.6)
    skin('cutmat', mat, 0.85, 'print')
    const face = print(1024, 1024, clockFace)
    face.repeat.setScalar(10 / 1.9); face.offset.set(-4.4 / 1.9, -1.95 / 1.9)
    skin('clock_face', face, 0.7, 'print')
    const dark = new MeshStandardMaterial({ color: 0x14130f, roughness: 0.5 }), red = new MeshStandardMaterial({ color: 0xd4421c, roughness: 0.5 })
    const hand = (l: number, w: number, z: number, back: number, m: MeshStandardMaterial) => { const g = new Group(), q = new Mesh(new BoxGeometry(w, l + back, 0.012), m); q.position.set(0, (l - back) / 2, 0); q.castShadow = true; g.add(q); g.position.set(5.35, 7.1, -2.7 + 0.115 + z); room.root.add(g); return g }
    this.hands3 = { h: hand(0.46, 0.05, 0, 0.1, dark), m: hand(0.72, 0.034, 0.018, 0.12, dark), s: hand(0.76, 0.011, 0.034, 0.2, red) }

    // bombilla y tubo del aplique: lo único que de verdad brilla
    this.bulb = new MeshBasicMaterial({ color: 0 })
    const b = new Mesh(new SphereGeometry(0.27, 24, 16), this.bulb)
    b.position.set(12.68, 6.7, -0.45)
    this.strip = new MeshBasicMaterial({ color: 0 })
    const st = new Mesh(new BoxGeometry(4.3, 0.02, 0.1), this.strip)
    st.position.set(-2.6, 8.79, -1.35)
    room.root.add(b, st)
    // el flexo no debe taparse a sí mismo
    room.get('lamp').traverse((o) => { o.castShadow = false })
  }

  bind(hands: Hands, place: () => Place, foley: Foley, t: (k: string) => string, ev: FixtureEvents) {
    const s = this.settings, far = () => ['room', 'shelf', 'bench', 'tv', 'deck'].includes(place())
    hands.add({ on: this.room.get('lamp'), when: far, priority: 1, label: () => t('lamp'), up: (_g, tap) => { if (tap) { foley.play('lamp'); ev.set({ lamp: !s().lamp }) } } })
    hands.add({ on: this.room.get('rack_light'), when: () => place() === 'room' || place() === 'shelf', priority: 2, label: () => t('rack.light'), up: (_g, tap) => { if (tap) { foley.play('lamp', 0.8, 1.2); ev.set({ rack: !s().rack }) } } })
    let from = 0
    hands.add({ on: this.win.group, when: () => place() === 'room' || place() === 'bench', cursor: 'ns-resize', label: () => t('blinds'), down: () => { from = this.win.raise }, drag: (g) => { const r = Math.max(0.02, Math.min(0.96, from - g.ty / 420)); if (Math.floor(r * 24) !== Math.floor(this.win.raise * 24)) foley.play('ratchet', 0.5, 0.8); this.win.raise = r }, up: (_g, tap) => { if (!tap) ev.set({ raise: this.win.raise }); else { foley.play('lever', 0.5, 0.8); ev.set({ blinds: s().blinds > 0.5 ? 0.1 : 0.9 }) } } })
    hands.add({ on: [this.room.get('clock'), this.room.get('clock_face')], when: () => place() === 'room' || place() === 'shelf', label: () => t('clock'), up: (_g, tap) => { if (tap) { foley.play('ratchet'); const seq = ['auto', ...Object.values(HOURS)] as const, i = seq.indexOf(s().hour as never); ev.set({ hour: seq[(i + 1) % seq.length] as Settings['hour'] }) } } })
    hands.add({ on: this.room.get('manual'), when: () => place() !== 'bench', label: () => t('manual'), hover: (o) => o && foley.play('tick', 0.4), up: (_g, tap) => { if (tap) { foley.play('paper'); ev.manual() } } })
    hands.add({ on: [this.room.get('musicbox'), this.room.get('musiclid')], label: () => t('musicbox'), when: () => place() !== 'bench', hover: (o) => { this.lidHover = o; if (o) foley.play('paper', 0.4, 0.7) }, up: (_g, tap) => { if (tap) ev.addMusic() } })
    hands.add({ on: this.blanks, when: () => (place() === 'room' || place() === 'bench') && !ev.busy(), priority: 1, label: () => t('mix.new'), hover: (o) => o && foley.play('tick', 0.4), up: (_g, tap) => { if (tap) { foley.play('shelfOut'); ev.blank() } } })
    // en la vista general, la plancha lleva a la mesa
    hands.add({ on: [this.room.get('cutmat'), this.room.get('dymo_body'), this.room.get('pencup'), ...[0, 1, 2].map((i) => this.room.get('washi' + i))], when: () => place() !== 'bench', label: () => t('go.bench'), hover: (o) => o && foley.play('tick', 0.4), up: (_g, tap) => { if (tap) ev.go('bench') } })
  }

  update(dt: number) {
    const s = this.settings(), l = this.light
    l.lamp.target = s.lamp ? 1 : 0; l.rack.target = s.rack ? 1 : 0; l.ambient.target = s.ambient; l.blinds.target = s.blinds
    const now = new Date(), h = now.getHours() + now.getMinutes() / 60 + now.getSeconds() / 3600
    const shown = s.hour === 'auto' ? h : s.hour
    if (Math.abs(shown - l.hour) > 0.004) l.setHour(shown, this.lastSec < 0)
    const sec = now.getSeconds() + now.getMilliseconds() / 1000, tick = Math.floor(sec) + Math.min(1, (sec % 1) * 12) - 1
    this.hands3.h.rotation.z = -((h % 12) / 12) * Math.PI * 2
    this.hands3.m.rotation.z = -((h % 1)) * Math.PI * 2
    this.hands3.s.rotation.z = -(tick / 60) * Math.PI * 2
    this.lastSec = sec
    this.lid.target = this.lidOpen ? 1.25 : this.lidHover ? 0.34 : 0
    this.room.get('musiclid').rotation.x = -Math.max(0, this.lid.step(dt))
    const w = l.lamp.value
    this.bulb.color.setRGB(9 * w + 0.25, 6.2 * w + 0.22, 3.6 * w + 0.18)
    this.strip.color.setRGB(7 * l.rack.value, 5.2 * l.rack.value, 3 * l.rack.value)
  }
}

/** Pila de cintas vírgenes con su precinto, esperando a que alguien grabe algo. */
function blankStack(model: Object3D) {
  const g = new Group(), src = model.getObjectByName('case_lo') as Mesh
  ;[['#d9491a', '60', 0.10], ['#22577a', '90', -0.16], ['#1b1b1d', '46', 0.05], ['#2e7d4f', '60', 0.24]].forEach(([c, n, a], i) => {
    const [cv, q] = canvas(1016, 170)
    q.fillStyle = c as string; q.fillRect(0, 0, 1016, 170); q.fillStyle = '#f3ead4'; q.fillRect(0, 128, 1016, 12)
    font(q, 'wide', 104); q.textBaseline = 'middle'; q.fillText(`FX ${n}`, 34, 70); font(q, 'archivo', 34, 650); q.textAlign = 'right'; q.fillText('NORMAL POSITION', 980, 50); q.fillText('TYPE I  ·  STEREO', 980, 92)
    const t = new CanvasTexture(cv); t.colorSpace = SRGBColorSpace; t.anisotropy = 8
    const one = new Group(), body = new Mesh(src.geometry, new MeshPhysicalMaterial({ color: c as string, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08 })), face = new Mesh(new PlaneGeometry(1.06, 0.16), new MeshPhysicalMaterial({ map: t, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.08 }))
    // tumbada, con el lomo hacia quien mira
    body.quaternion.copy(new Quaternion().setFromEuler(new Euler(-Math.PI / 2, 0, -Math.PI / 2, 'YXZ')))
    body.rotation.set(-Math.PI / 2, 0, Math.PI / 2)
    face.position.set(0, 0, 0.3525)
    body.castShadow = body.receiveShadow = true
    one.add(body, face); one.position.set((i % 2) * 0.04, 0.088 + i * 0.172, 0); one.rotation.y = a as number
    g.add(one)
  })
  g.position.set(7.75, 0, 0.55); g.rotation.y = 0.24
  return g
}

// ————— láminas —————
function grainOver(g: G, w: number, h: number) { for (let i = 0; i < 9000; i++) { g.fillStyle = Math.random() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.05)'; g.fillRect(Math.random() * w, Math.random() * h, 2, 2) } }

function posterOne(g: G) {
  const W = 1128, H = 1600
  g.fillStyle = '#e9dcc0'; g.fillRect(0, 0, W, H)
  // un carrete enorme como un sol, con la cinta cayendo en franjas
  const cs = ['#b8391f', '#e0702c', '#efa93b', '#2f7f7a', '#1c4a55']
  const cx = 690, cy = 560
  cs.forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 62; g.beginPath(); g.arc(cx, cy, 430 - i * 62, Math.PI, Math.PI * 2.5); g.stroke(); g.beginPath(); g.moveTo(cx - 430 + i * 62, cy); g.lineTo(cx - 430 + i * 62, H * 0.78); g.stroke() })
  g.fillStyle = '#e9dcc0'; g.beginPath(); g.arc(cx, cy, 118, 0, 7); g.fill()
  g.fillStyle = '#1b1714'; for (let i = 0; i < 6; i++) { g.save(); g.translate(cx, cy); g.rotate((i * Math.PI) / 3 + 0.2); g.fillRect(-15, 52, 30, 66); g.restore() }
  g.fillStyle = '#1b1714'; font(g, 'fraunces', 196, 800); g.textAlign = 'left'; g.fillText('Cara A,', 84, 1386); g.fillText('cara B', 84, 1524)
  font(g, 'archivo', 25, 650); g.textAlign = 'right'; ;['SALÓN DEL SONIDO', 'DOMÉSTICO', '12–16 OCTUBRE 1984', 'PALACIO DE CRISTAL'].forEach((s, i) => g.fillText(s, W - 84, 1424 + i * 33))
  grainOver(g, W, H)
}
function posterTwo(g: G) {
  const W = 1172, H = 1600
  g.fillStyle = '#17324a'; g.fillRect(0, 0, W, H)
  g.fillStyle = '#f0c46b'; g.beginPath(); g.arc(W / 2, 640, 330, 0, 7); g.fill()
  for (let i = 0; i < 13; i++) { g.fillStyle = '#17324a'; g.fillRect(200, 660 + i * 26, 780, 4 + i * 1.7) }
  g.strokeStyle = '#ea6a47'; g.lineWidth = 9
  for (let k = 0; k < 9; k++) { g.beginPath(); for (let x = 0; x <= W; x += 8) g.lineTo(x, 1010 + k * 26 + Math.sin(x * 0.012 + k * 0.5) * 34 * Math.sin((x / W) * Math.PI)); g.stroke() }
  g.fillStyle = '#f4ead2'; g.textAlign = 'center'; font(g, 'shrikhand', 148); g.fillText('Onda', W / 2, 210); font(g, 'archivo', 34, 700); g.fillText('CICLO DE RADIO NOCTURNA', W / 2, 272)
  font(g, 'archivo', 30, 550); g.fillText('DE MEDIANOCHE A SEIS  ·  98.4 FM', W / 2, 1500)
  grainOver(g, W, H)
}
function manualCover(g: G) {
  const W = 700, H = 1000
  g.fillStyle = '#efe5cf'; g.fillRect(0, 0, W, H); g.fillStyle = '#e5541a'; g.fillRect(0, 0, W, 300)
  g.fillStyle = '#efe5cf'; font(g, 'wide', 118); g.textAlign = 'left'; g.fillText('TAPE', 46, 190)
  g.fillStyle = '#1b1714'; font(g, 'archivo', 46, 750); g.fillText('Manual de', 48, 400); g.fillText('instrucciones', 48, 454)
  g.strokeStyle = '#1b1714'; g.lineWidth = 7; g.strokeRect(120, 560, 460, 290); g.beginPath(); g.roundRect(210, 640, 280, 96, 48); g.stroke(); for (const x of [270, 430]) { g.beginPath(); g.arc(x, 688, 24, 0, 7); g.stroke() }
  font(g, 'archivo', 26, 550); g.fillText('Léalo una vez y piérdalo con gusto', 48, 940)
}
function cuttingMat(g: G) {
  const W = 2080, H = 1440, k = 40
  g.fillStyle = '#1c4940'; g.fillRect(0, 0, W, H)
  for (let x = 1; x < 52; x++) { g.strokeStyle = x % 5 ? 'rgba(222,232,190,.13)' : 'rgba(222,232,190,.34)'; g.lineWidth = x % 5 ? 1.5 : 2.4; g.beginPath(); g.moveTo(x * k, 60); g.lineTo(x * k, H - 60); g.stroke() }
  for (let y = 1; y < 36; y++) { g.strokeStyle = (y - 3) % 5 ? 'rgba(222,232,190,.13)' : 'rgba(222,232,190,.34)'; g.lineWidth = 1.5; g.beginPath(); g.moveTo(60, y * k); g.lineTo(W - 60, y * k); g.stroke() }
  g.strokeStyle = 'rgba(222,232,190,.4)'; g.lineWidth = 3; g.strokeRect(60, 60, W - 120, H - 120)
  g.beginPath(); g.moveTo(60, H - 60); g.lineTo(H - 60, 60); g.moveTo(W - 60, H - 60); g.lineTo(W - 60 - (H - 120), 60); g.stroke()
  g.fillStyle = 'rgba(222,232,190,.6)'; font(g, 'archivo', 24, 600); g.textAlign = 'center'; for (let x = 5; x < 52; x += 5) g.fillText(String(x), x * k, 48)
  g.textAlign = 'left'; font(g, 'wide', 34); g.fillText('TAPE  A2', 90, H - 80)
  for (let i = 0; i < 70; i++) { g.strokeStyle = `rgba(200,220,190,${Math.random() * 0.16})`; g.lineWidth = 1 + Math.random(); const x = Math.random() * W, y = Math.random() * H, a = Math.random() > 0.6 ? 0 : Math.PI / 2, l = 60 + Math.random() * 500; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + 0.03) * l, y + Math.sin(a + 0.03) * l); g.stroke() }
}
function clockFace(g: G) {
  g.fillStyle = '#f0e8d4'; g.fillRect(0, 0, 1024, 1024); g.translate(512, 512)
  g.fillStyle = '#1b1814'
  for (let i = 0; i < 60; i++) { g.save(); g.rotate((i / 60) * Math.PI * 2); if (i % 5) g.fillRect(-2.5, -468, 5, 22); else g.fillRect(-7, -468, 14, 54); g.restore() }
  g.textAlign = 'center'; g.textBaseline = 'middle'; font(g, 'archivo', 92, 650)
  for (let i = 1; i <= 12; i++) { const a = (i / 12) * Math.PI * 2; g.fillText(String(i), Math.sin(a) * 350, -Math.cos(a) * 350 + 4) }
  font(g, 'wide', 34); g.fillText('TAPE', 0, -150); font(g, 'archivo', 24, 500); g.fillText('QUARTZ', 0, 170)
  g.setTransform(1, 0, 0, 1, 0, 0)
}
