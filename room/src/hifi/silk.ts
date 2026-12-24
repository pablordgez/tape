/** Serigrafía de los frontales, iconos de las teclas y carátulas de los instrumentos. */
import { CanvasTexture, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace } from 'three'
import { FONTS } from '../tape/look'
import { canvas } from '../world/textures'

type G = CanvasRenderingContext2D
const type = (g: G, size: number, w = 650, stretch = 'expanded') => { (g as any).fontStretch = stretch; g.font = `${w} ${size}px ${FONTS.archivo.css}` }

/** Lámina impresa de w x h unidades con origen abajo-izquierda en (x0, y0). */
function sheet(w: number, h: number, ppu: number, draw: (g: G) => void) {
  const [c, g] = canvas(Math.round(w * ppu), Math.round(h * ppu))
  const paint = () => { g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height); g.setTransform(ppu, 0, 0, ppu, 0, 0); draw(g) }
  paint()
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace; t.anisotropy = 16
  const m = new Mesh(new PlaneGeometry(w, h), new MeshStandardMaterial({ map: t, transparent: true, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }))
  m.receiveShadow = true
  return { mesh: m, repaint: () => { paint(); t.needsUpdate = true } }
}

export function deckSilk(ink: () => string) {
  const W = 4.3, H = 1.46, X = (x: number) => x + W / 2, Y = (y: number) => H - y
  return sheet(W, H, 900, (g) => {
    const c = ink()
    g.fillStyle = c; g.strokeStyle = c; g.textAlign = 'left'; g.textBaseline = 'alphabetic'
    type(g, 0.072, 850, 'extra-expanded'); g.fillText('TAPE', X(-2.0), Y(1.375))
    type(g, 0.034, 550, 'normal'); g.fillText('TW-88  STEREO DOUBLE CASSETTE DECK', X(-1.69), Y(1.378))
    g.textAlign = 'right'; type(g, 0.034, 550, 'normal'); g.fillText('AUTO REVERSE  ·  BLANK SKIP  ·  HIGH SPEED DUBBING', X(2.0), Y(1.378)); g.textAlign = 'center'
    type(g, 0.05, 800, 'expanded'); g.fillText('A', X(-0.735), Y(1.27)); g.fillText('B', X(0.735), Y(1.27))
    type(g, 0.028, 600, 'normal'); g.fillText('PLAY', X(-0.735), Y(1.225)); g.fillText('REC', X(0.735), Y(1.225))
    const lever = (x: number, t: string, o: string[]) => {
      type(g, 0.032, 700, 'normal'); g.fillText(t, X(x), Y(0.405))
      type(g, 0.028, 550, 'normal'); o.forEach((s, i) => g.fillText(s, X(x + (o.length === 3 ? (i - 1) * 0.065 : (i - 0.5) * 0.13)), Y(0.212)))
      g.lineWidth = 0.004; g.beginPath(); g.moveTo(X(x - 0.1), Y(0.385)); g.lineTo(X(x + 0.1), Y(0.385)); g.stroke()
    }
    lever(-0.48, 'TAPE TYPE', ['I', 'II', 'IV'])
    lever(-0.16, 'REVERSE', ['1', '2', '∞'])
    lever(0.16, 'MONITOR', ['CLEAN', 'TAPE'])
    lever(0.48, 'DUBBING', ['×1', 'HI'])
    type(g, 0.024, 500, 'normal'); g.fillText('MADE FOR LISTENING', X(0), Y(0.085))
  })
}

export function ampSilk(ink: () => string) {
  const W = 4.3, H = 1.48, X = (x: number) => x + W / 2, Y = (y: number) => H - y
  return sheet(W, H, 900, (g) => {
    const c = ink()
    g.fillStyle = c; g.strokeStyle = c; g.textBaseline = 'alphabetic'; g.textAlign = 'left'
    type(g, 0.072, 850, 'extra-expanded'); g.fillText('TAPE', X(-1.95), Y(1.385))
    type(g, 0.034, 550, 'normal'); g.fillText('SA-55  INTEGRATED STEREO AMPLIFIER', X(-1.64), Y(1.388))
    g.textAlign = 'center'; type(g, 0.036, 700, 'normal')
    g.fillText('VOLUME', X(1.38), Y(0.235)); g.fillText('POWER', X(-1.78), Y(0.12)); g.fillText('PHONES', X(-1.28), Y(0.12))
    for (const [x, t] of [[-0.62, 'BASS'], [-0.12, 'TREBLE'], [0.38, 'BALANCE']] as const) {
      g.fillText(t, X(x), Y(0.072))
      g.lineWidth = 0.005
      for (let i = 0; i <= 10; i++) { const a = ((-135 + i * 27) * Math.PI) / 180, r = 0.142, l = i % 5 === 0 ? 0.03 : 0.018; g.beginPath(); g.moveTo(X(x + Math.sin(a) * r), Y(0.27 + Math.cos(a) * r)); g.lineTo(X(x + Math.sin(a) * (r + l)), Y(0.27 + Math.cos(a) * (r + l))); g.stroke() }
    }
    g.lineWidth = 0.007
    for (let i = 0; i <= 40; i++) {
      const a = ((-145 + i * 7.25) * Math.PI) / 180, r = 0.525, l = i % 4 === 0 ? 0.04 : 0.02
      g.beginPath(); g.moveTo(X(1.38 + Math.sin(a) * r), Y(0.86 + Math.cos(a) * r)); g.lineTo(X(1.38 + Math.sin(a) * (r + l)), Y(0.86 + Math.cos(a) * (r + l))); g.stroke()
    }
    type(g, 0.04, 650, 'normal'); g.fillText('0', X(1.03), Y(0.31)); g.fillText('10', X(1.735), Y(0.31))
  })
}

const ICON: Record<string, (g: G) => void> = {
  rew: (g) => { arrow(g, 12, -1); arrow(g, 32, -1) }, ff: (g) => { arrow(g, 12, 1); arrow(g, 32, 1) }, play: (g) => arrow(g, 21, 1, 1.25),
  stop: (g) => g.fillRect(20, 20, 24, 24), pause: (g) => { g.fillRect(20, 18, 8, 28); g.fillRect(36, 18, 8, 28) },
  eject: (g) => { g.beginPath(); g.moveTo(32, 15); g.lineTo(50, 35); g.lineTo(14, 35); g.closePath(); g.fill(); g.fillRect(14, 40, 36, 7) },
  rec: (g) => { g.beginPath(); g.arc(32, 32, 14, 0, 7); g.fill() }
}

/** Icono para la cara de una tecla. */
export function keyIcon(name: string, color: number) {
  const [c, g] = canvas(128, 128)
  g.scale(2, 2); g.fillStyle = '#fff'
  ICON[name]?.(g)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8
  return new MeshBasicMaterial({ map: t, color, transparent: true, opacity: 0.86, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
}
function arrow(g: G, x: number, d: 1 | -1, k = 1) { const w = 20 * k, h = 13 * k; g.beginPath(); if (d > 0) { g.moveTo(x, 32 - h); g.lineTo(x + w, 32); g.lineTo(x, 32 + h) } else { g.moveTo(x + w, 32 - h); g.lineTo(x, 32); g.lineTo(x + w, 32 + h) } g.closePath(); g.fill() }

/** Esfera de vúmetro: papel cálido, escala no lineal y zona roja. */
export function meterFace(ch: 'L' | 'R') {
  const [c, g] = canvas(1024, 640)
  g.fillStyle = '#f3dfb0'; g.fillRect(0, 0, 1024, 640)
  const v = g.createRadialGradient(512, 560, 60, 512, 420, 720)
  v.addColorStop(0, '#fff2cc'); v.addColorStop(0.55, '#f0d090'); v.addColorStop(1, '#a86b28')
  g.fillStyle = v; g.fillRect(0, 0, 1024, 640)
  const cx = 512, cy = 690, R = 470
  const P = (db: number, r: number) => { const a = angleOf(db); return [cx + Math.sin(a) * r, cy - Math.cos(a) * r] as const }
  g.lineCap = 'butt'
  g.strokeStyle = '#1b130a'; g.lineWidth = 5; g.beginPath(); g.arc(cx, cy, R, angleOf(-20) - Math.PI / 2, angleOf(0) - Math.PI / 2); g.stroke()
  g.strokeStyle = '#b8261a'; g.lineWidth = 15; g.beginPath(); g.arc(cx, cy, R + 5, angleOf(0) - Math.PI / 2, angleOf(3) - Math.PI / 2); g.stroke()
  g.textAlign = 'center'; g.textBaseline = 'middle'
  for (const db of [-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]) {
    const red = db > 0, [x0, y0] = P(db, R), [x1, y1] = P(db, R + 34), [tx, ty] = P(db, R + 66)
    g.strokeStyle = g.fillStyle = red ? '#b8261a' : '#1b130a'; g.lineWidth = 5
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke()
    type(g, 40, 700, 'normal'); g.fillText(String(Math.abs(db)), tx, ty)
  }
  g.fillStyle = '#1b130a'; type(g, 92, 750, 'expanded'); g.fillText('VU', 512, 430)
  type(g, 40, 650, 'normal'); g.fillText(ch === 'L' ? 'LEFT' : 'RIGHT', 512, 505); g.fillText('−', 76, 200); g.fillStyle = '#b8261a'; g.fillText('+', 948, 200)
  const t = new CanvasTexture(c)
  t.colorSpace = SRGBColorSpace; t.anisotropy = 8
  return t
}
/** Ángulo de la aguja (0 = vertical) para un nivel en VU. */
export function angleOf(vu: number) {
  const f = Math.min(1.06, Math.max(0, 10 ** (vu / 20)) / 10 ** (3 / 20))
  return (-46 + f * 92) * (Math.PI / 180)
}
