/** La imprenta: dibuja carátulas, lomos y etiquetas en milímetros sobre un canvas de cualquier resolución. */
import type { CardStyle, Look } from '@shared/types'
import { hash, rng } from '../core/random'
import { hue, ink, lum, mix } from './color'
import { FONTS, HAND, type FontId } from './look'
import { mmss, used, type Side, type Tape } from './model'
import { drawPieces } from './pieces'

export type G = CanvasRenderingContext2D
export type Img = CanvasImageSource & { width: number; height: number }

export const CARD = { flap: 16, spine: 12.7, front: 65, w: 93.7, h: 101.6 }
export const LABEL = { w: 90, h: 42.5, holeY: 25.45, holeH: 16.5, holeW: 60 }

export interface Print { tape: Tape; look: Look; art: Img | null; pics: Map<string, Img>; t: (k: string) => string }

// ————— letra —————
export function face(g: G, id: FontId | string, size: number, weight?: number) {
  const f = FONTS[id as FontId] ?? FONTS.archivo
  ;(g as any).fontStretch = f.stretch
  g.font = `${weight ?? f.weight} ${size}px ${f.css}, 'Archivo Variable', sans-serif`
}
const UI = (g: G, size: number, w = 600) => face(g, 'archivo', size, w)

/** Escribe en una línea encogiendo la letra hasta `min` y recortando con puntos si aún no cabe. */
export function line(g: G, id: string, s: string, x: number, y: number, max: number, size: number, min = size * 0.55, weight?: number) {
  let z = size
  face(g, id, z, weight)
  const w = g.measureText(s).width
  if (w > max) { z = Math.max(min, (size * max) / w); face(g, id, z, weight) }
  if (g.measureText(s).width > max + 0.05) { let n = s.length; while (n > 1 && g.measureText(s.slice(0, n).trimEnd() + '…').width > max) n--; s = s.slice(0, n).trimEnd() + '…' }
  g.fillText(s, x, y)
  // el bolígrafo aprieta: la letra manuscrita necesita algo más de cuerpo que su contorno
  if (id === 'pen' || id === 'neat') { g.strokeStyle = g.fillStyle; g.lineWidth = z * 0.022; g.strokeText(s, x, y) }
  return { size: z, width: Math.min(max, g.measureText(s).width) }
}

/** Reparte en líneas y busca el cuerpo más grande que llena la caja. Devuelve la altura usada. */
export function block(g: G, id: string, s: string, x: number, y: number, w: number, h: number, big: number, small: number, lead = 1.02, paint = true) {
  const words = s.split(/\s+/)
  for (let z = big; ; z *= 0.93) {
    face(g, id, z)
    const lines: string[] = []
    let cur = ''
    let ok = true
    for (const q of words) {
      const next = cur ? cur + ' ' + q : q
      if (g.measureText(next).width <= w) cur = next
      else { if (cur) lines.push(cur); cur = q; if (g.measureText(q).width > w) ok = false }
    }
    if (cur) lines.push(cur)
    if ((ok && lines.length * z * lead <= h) || z < small) {
      if (z < small) { const n = Math.max(1, Math.floor(h / (z * lead))); if (lines.length > n) { lines.length = n; lines[n - 1] = lines[n - 1].slice(0, -1) + '…' } }
      if (paint) lines.forEach((l, i) => g.fillText(l, x, y + z * 0.80 + i * z * lead, w))
      return { size: z, height: lines.length * z * lead, lines: lines.length }
    }
  }
}

function cover(g: G, img: Img, x: number, y: number, w: number, h: number, fx = 0.5, fy = 0.5) {
  const k = Math.max(w / img.width, h / img.height), sw = w / k, sh = h / k
  g.drawImage(img, (img.width - sw) * fx, (img.height - sh) * fy, sw, sh, x, y, w, h)
}

/** Papel impreso: fibra, tinta desigual y bordes ligeramente más oscuros. */
function stock(g: G, w: number, h: number, wear: number, seed: string) {
  const r = rng(seed)
  g.save()
  for (let i = 0; i < 420; i++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(40,20,0,.05)'; g.fillRect(r() * w, r() * h, 0.1 + r() * 0.5, 0.1 + r() * 0.12) }
  if (wear > 0.02) {
    const v = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.3, w / 2, h / 2, Math.max(w, h) * 0.72)
    v.addColorStop(0, 'rgba(120,80,30,0)'); v.addColorStop(1, `rgba(120,80,30,${0.22 * wear})`)
    g.fillStyle = v; g.fillRect(0, 0, w, h)
    g.lineCap = 'round'
    for (let i = 0; i < 40 * wear; i++) {
      const x = r() * w, y = r() * h, a = r() * 6.3, l = 1 + r() * 9 * wear
      g.strokeStyle = `rgba(255,250,235,${0.12 + r() * 0.35 * wear})`; g.lineWidth = 0.05 + r() * 0.12
      g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l * 0.5 + r(), y + Math.sin(a) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
    }
  }
  g.restore()
}

/** Pliegue gastado: la tinta salta justo en la doblez. */
function fold(g: G, x: number, h: number, wear: number, seed: string) {
  const r = rng(seed)
  g.fillStyle = 'rgba(0,0,0,.10)'; g.fillRect(x - 0.1, 0, 0.14, h)
  g.fillStyle = `rgba(255,248,230,${0.10 + wear * 0.5})`
  for (let y = 0; y < h; y += 0.4) if (r() < 0.2 + wear * 0.7) g.fillRect(x - 0.12 - r() * 0.2 * wear, y, 0.16 + r() * 0.45 * wear, 0.4)
}

export const cleanTitle = (t: Tape) => t.title + (t.vols > 1 ? ` · ${t.vol}/${t.vols}` : '')
const TYPES: Record<number, string> = { 46: 'I', 60: 'I', 74: 'II', 90: 'II', 100: 'II', 110: 'IV', 120: 'I' }

// ————— lomo —————
/** Lomo tumbado: 101,6 x 12,7 mm, texto de izquierda a derecha. Es lo que se lee en la estantería. */
export function spine(g: G, p: Print) {
  const { tape: t, look: k } = p, W = CARD.h, H = CARD.spine, [main, accent, paper] = k.colors
  const style = resolved(k.card, t), v = hash(t.catalog) % 4
  const title = cleanTitle(t), sub = t.artist
  g.save()
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'
  const right = (bg: string) => { UI(g, 2.3, 600); g.textAlign = 'right'; g.fillStyle = ink(bg, [accent], 3); g.fillText(t.catalog, W - 3, 5.4); g.fillText(`C-${t.length}${t.year ? '  ' + t.year : ''}`, W - 3, 9.4); g.textAlign = 'left' }
  if (style === 'lines' || style === 'blank') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    g.fillStyle = main; g.fillRect(0, 0, 9.5, H)
    g.fillStyle = ink(main, [paper]); face(g, 'wide', 4.2); g.textAlign = 'center'; g.fillText(String(t.length), 4.75, 7.9); g.textAlign = 'left'
    g.strokeStyle = mix(paper, main, 0.45); g.lineWidth = 0.12
    g.beginPath(); g.moveTo(12, 9.7); g.lineTo(W - 4, 9.7); g.stroke()
    g.fillStyle = ink(paper, ['#1d2a57', '#1a1a1a'])
    line(g, HAND.includes(k.font as FontId) ? k.font : 'pen', t.title, 13, 8.9, W - 20, k.font === 'marker' ? 7 : 9.5, 5)
  } else if (style === 'bleed' && p.art) {
    cover(g, p.art, 0, 0, W, H, 0.5, 0.5)
    g.fillStyle = main; g.globalAlpha = 0.86; g.fillRect(0, 0, W, H); g.globalAlpha = 1
    cover(g, p.art, 0, 0, H * 1.05, H)
    g.fillStyle = ink(main, [paper, accent])
    const a = line(g, k.font, title, H + 4, sub ? 6.7 : 8.6, W - H - 24, 6.4, 3.4)
    if (sub) { g.globalAlpha = 0.86; line(g, 'archivo', sub, H + 4, 10.6, W - H - 24, 3.1, 2.3, 550); g.globalAlpha = 1 }
    void a
    right(main)
  } else if (style === 'stripes') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    const cs = [main, accent, mix(main, accent, 0.5), mix(accent, paper, 0.45)]
    cs.forEach((c, i) => { g.fillStyle = c; g.fillRect(0, H - 1.35 * (i + 1), W, 1.35) })
    g.fillStyle = ink(paper, [main])
    const tw = line(g, k.font, title, 4, 6.5, W * 0.56, 5.6, 3.3)
    g.fillStyle = ink(paper, [mix(main, '#222222', 0.3)])
    line(g, 'archivo', sub, 4 + tw.width + 3, 6.4, W - tw.width - 32, 3.2, 2.4, 550)
    UI(g, 2.3); g.textAlign = 'right'; g.fillText(`${t.catalog}   C-${t.length}`, W - 3, 5.9); g.textAlign = 'left'
  } else if (style === 'band' || style === 'jp') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    const flip = v < 2, one = flip ? main : paper, two = flip ? paper : main
    g.fillStyle = two; g.fillRect(0, 0, W, H)
    g.fillStyle = one; g.fillRect(0, 0, W * 0.36, H)
    g.fillStyle = accent; g.fillRect(W * 0.36, 0, 1.2, H)
    g.fillStyle = ink(one, [two]); line(g, 'archivo', sub.toUpperCase(), 4, 7.8, W * 0.36 - 7, 4, 2.4, 750)
    g.fillStyle = ink(two, [one]); line(g, k.font, title, W * 0.36 + 5, 8.3, W * 0.64 - 28, 6, 3.3)
    right(two)
  } else {
    // art, grid, type: tinta plana con lomo tipográfico
    const bg = hash(t.catalog + 'x') % 7 === 0 && lum(paper) > 0.3 ? paper : main
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    const fg = ink(bg, bg === main ? [paper, accent] : [main])
    if (v < 2) { g.fillStyle = accent; g.fillRect(0, 0, 2.6, H) } else { g.fillStyle = ink(bg, [accent], 2); g.fillRect(0, 0, W, 0.9); g.fillRect(0, H - 0.9, W, 0.9) }
    g.fillStyle = fg
    if (style === 'grid' || v === 3) {
      line(g, 'archivo', sub, 6, 5.1, W - 30, 3, 2.3, 650)
      line(g, k.font, title, 6, 10.4, W - 30, 5.2, 3.2)
    } else {
      const a = line(g, k.font, title, 6, 8.4, W * 0.55, 6.6, 3.5)
      g.globalAlpha = 0.88; line(g, 'archivo', sub, 6 + a.width + 3.5, 8.2, W - a.width - 34, 3.4, 2.4, 550); g.globalAlpha = 1
    }
    right(bg)
  }
  stock(g, W, H, k.wear * 0.8, t.id + 'sp')
  g.restore()
}

const resolved = (s: CardStyle, t: Tape): CardStyle => (s === 'auto' ? (t.kind === 'mix' ? 'lines' : t.album?.art ? 'art' : 'type') : s)

// ————— frente —————
function front(g: G, p: Print) {
  const { tape: t, look: k, art } = p, W = CARD.front, H = CARD.h, [main, accent, paper] = k.colors
  let style = resolved(k.card, t)
  if (!art && ['art', 'bleed', 'band', 'jp', 'grid'].includes(style)) style = 'type'
  const title = t.title, foot = (y: number, c: string) => {
    g.fillStyle = c; UI(g, 2.1, 550)
    g.fillText(`${t.catalog}  ·  C-${t.length}  ·  TYPE ${TYPES[t.length] ?? 'I'}`, 4, y)
    g.textAlign = 'right'; g.fillText(t.vols > 1 ? `VOL. ${t.vol}/${t.vols}` : t.year ? String(t.year) : '', W - 4, y); g.textAlign = 'left'
  }
  g.save()
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'
  if (style === 'bleed') {
    cover(g, art!, 0, 0, W, H)
    const d = g.createLinearGradient(0, H * 0.62, 0, H)
    d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(0,0,0,.72)')
    g.fillStyle = d; g.fillRect(0, H * 0.62, W, H * 0.38)
    g.fillStyle = '#fff8ea'
    const b = block(g, k.font, title, 4, 0, W - 8, 20, 11, 4, 1, false)
    block(g, k.font, title, 4, H - 12 - b.height, W - 8, 20, 11, 4, 1)
    line(g, 'archivo', t.artist, 4, H - 7.6, W - 8, 3.6, 2.4, 600)
    foot(H - 3, 'rgba(255,248,234,.75)')
  } else if (style === 'band') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    g.fillStyle = main; g.fillRect(0, 0, W, 14)
    g.fillStyle = ink(main, [paper]); line(g, 'wide', t.artist.toUpperCase(), 5, 9, W - 10, 5, 2.6)
    cover(g, art!, 5, 18, W - 10, W - 10)
    g.fillStyle = accent; g.fillRect(5, 18 + W - 10 + 1.6, W - 10, 0.9)
    g.fillStyle = ink(paper, [main]); block(g, k.font, title, 5, 79, W - 10, 16, 8, 3.6)
    foot(H - 3, ink(paper, [mix(main, '#444444', 0.4)]))
  } else if (style === 'jp') {
    // tira obi a la izquierda
    cover(g, art!, 0, 0, W, H)
    const o = 17
    g.fillStyle = paper; g.fillRect(0, 0, o, H)
    g.fillStyle = main; g.fillRect(0, 0, o, 21); g.fillRect(0, H - 8, o, 8)
    g.fillStyle = ink(main, [paper]); face(g, 'wide', 5.6); g.textAlign = 'center'; g.fillText(String(t.length), o / 2, 10); UI(g, 2.1, 700); g.fillText('MINUTES', o / 2, 14.4); g.fillText('STEREO', o / 2, 17.6); g.fillText(t.catalog, o / 2, H - 3.3); g.textAlign = 'left'
    g.save(); g.translate(o * 0.42, 25); g.rotate(Math.PI / 2)
    g.fillStyle = ink(paper, [main]); line(g, k.font, title, 0, -1.6, 64, 7, 3.4)
    g.fillStyle = ink(paper, ['#2a2520']); line(g, 'archivo', t.artist, 0, 4.4, 64, 3.3, 2.4, 600)
    g.restore()
    g.fillStyle = 'rgba(0,0,0,.22)'; g.fillRect(o, 0, 0.35, H)
  } else if (style === 'grid') {
    g.fillStyle = main; g.fillRect(0, 0, W, H)
    const c = ink(main, [paper, accent]); g.fillStyle = c
    g.fillRect(4, 4, W - 8, 0.35); g.fillRect(4, 27, W - 8, 0.35)
    block(g, 'archivo', title, 4, 5.2, W * 0.62, 20, 8.6, 3.4, 0.98)
    UI(g, 2.6, 600); let y = 8
    for (const s of [t.artist, String(t.year ?? ''), t.album?.genre ?? '', t.catalog]) if (s) { line(g, 'archivo', s, W * 0.69, y, W * 0.31 - 4, 2.6, 2, 600); y += 4.1 }
    cover(g, art!, 4, 31, W - 8, W - 8)
    foot(H - 4, c)
  } else if (style === 'stripes') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    const cs = [main, accent, mix(main, accent, 0.5), mix(accent, paper, 0.45)], cy = 60
    cs.forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 4.6; g.beginPath(); g.moveTo(-2, cy + 24 + i * 4.6); g.lineTo(W * 0.4, cy + 24 + i * 4.6); g.arc(W * 0.4, cy + 24 + i * 4.6 - (30 - i * 4.6 + 13.8), 30 - i * 4.6 + 13.8, Math.PI / 2, 0, true); g.lineTo(W * 0.4 + 43.8 - i * 4.6, -4); g.stroke() })
    if (art) { g.save(); g.beginPath(); g.arc(20, 47, 15.5, 0, 7); g.clip(); cover(g, art, 4.5, 31.5, 31, 31); g.restore() } else { g.fillStyle = main; g.beginPath(); g.arc(18, 48, 12, 0, 7); g.fill() }
    g.fillStyle = ink(paper, [main])
    block(g, k.font, title, 4, 5, W * 0.62, 24, 11, 4)
    line(g, 'archivo', t.artist, 4, H - 7.2, W * 0.8, 4, 2.6, 650)
    foot(H - 3, ink(paper, ['#5a5044']))
  } else if (style === 'type') {
    g.fillStyle = main; g.fillRect(0, 0, W, H)
    const r = rng(t.catalog), kind = Math.floor(r() * 3)
    if (kind === 0) { g.fillStyle = accent; g.beginPath(); g.arc(W * 0.72, H * 0.72, 24, 0, 7); g.fill(); g.fillStyle = mix(accent, main, 0.4); g.beginPath(); g.arc(W * 0.72, H * 0.72, 24, -0.4, 2.74); g.fill() }
    else if (kind === 1) for (let i = 0; i < 9; i++) { g.fillStyle = i % 2 ? accent : mix(main, paper, 0.18); g.fillRect(0, H * 0.52 + i * 4.4, W * (0.25 + 0.75 * Math.abs(Math.sin(i * 0.9 + r() * 6))), 2.8) }
    else { g.strokeStyle = accent; g.lineWidth = 0.7; for (let i = 0; i < 14; i++) { g.beginPath(); for (let x = 0; x <= W; x += 1.5) g.lineTo(x, H * 0.55 + i * 2.7 + Math.sin(x * 0.16 + i * 0.35) * 3 * Math.sin((x / W) * Math.PI)); g.stroke() } }
    g.fillStyle = ink(main, [paper, accent]); block(g, k.font, title, 4, 6, W - 8, 36, 15, 4.4, 0.98)
    line(g, 'archivo', t.artist, 4, H - 7.4, W - 8, 4, 2.6, 650)
    foot(H - 3, ink(main, [mix(paper, main, 0.3)]))
  } else if (style === 'lines' || style === 'blank') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    if (style === 'lines') ruled(g, p, W, H)
    else { g.fillStyle = main; g.fillRect(0, 0, W, 5); face(g, 'wide', 2.6); g.fillStyle = ink(main, [paper]); g.fillText(`TAPE  FX ${t.length}`, 4, 3.5) }
  } else {
    // art: cuadrada arriba, texto debajo
    const bg = lum(paper) > 0.4 && hue(main) % 2 < 1 ? paper : main
    g.fillStyle = bg; g.fillRect(0, 0, W, H)
    cover(g, art!, 0, 0, W, W)
    g.fillStyle = accent; g.fillRect(0, W, W, 1)
    const c = ink(bg, bg === main ? [paper, accent] : [main]); g.fillStyle = c
    block(g, k.font, title, 4, W + 4.5, W - 8, 18.5, 9.5, 3.8)
    line(g, 'archivo', t.artist, 4, H - 8, W - 8, 4, 2.6, 650)
    foot(H - 3.2, c)
  }
  g.restore()
}

/** Ficha de cinta virgen con sus renglones; las canciones se escriben a mano según se graban. */
function ruled(g: G, p: Print, W: number, H: number) {
  const { tape: t, look: k } = p, [main, accent, paper] = k.colors, hand = HAND.includes(k.font as FontId) ? k.font : 'pen', pen = ink(paper, ['#1d2a57', '#1a1a1a'])
  g.fillStyle = main; g.fillRect(0, 0, W, 13)
  g.fillStyle = ink(main, [paper]); face(g, 'wide', 6.4); g.fillText(`FX ${t.length}`, 4, 8.6)
  UI(g, 1.9, 650); g.fillText('NORMAL POSITION  ·  TYPE I', 4, 11.4)
  g.fillStyle = accent; g.fillRect(0, 13, W, 0.9)
  g.fillStyle = pen; line(g, hand, t.title, 4.5, 22.6, W - 9, hand === 'marker' ? 7.5 : 11, 5)
  g.strokeStyle = mix(paper, main, 0.35); g.lineWidth = 0.13
  g.beginPath(); g.moveTo(4, 24.4); g.lineTo(W - 4, 24.4); g.stroke()
  const col = (W - 8 - 2) / 2
  ;(['a', 'b'] as Side[]).forEach((s, i) => {
    const x = 4 + i * (col + 2), y0 = 30
    g.fillStyle = main; g.fillRect(x, y0 - 3.4, 4, 4); g.fillStyle = ink(main, [paper]); face(g, 'wide', 2.9); g.textAlign = 'center'; g.fillText(s.toUpperCase(), x + 2, y0 - 0.35); g.textAlign = 'left'
    const cuts = t.sides[s]
    g.fillStyle = mix(paper, '#000000', 0.55); UI(g, 1.9, 550); g.fillText(cuts.length ? mmss(used(cuts)) : '', x + 5.2, y0 - 0.6)
    const rows = 16, dy = (H - y0 - 6) / rows, extra = cuts.length > rows
    for (let n = 0; n < rows; n++) {
      const y = y0 + dy * (n + 1)
      g.strokeStyle = mix(paper, main, 0.28); g.beginPath(); g.moveTo(x, y); g.lineTo(x + col, y); g.stroke()
      const c = cuts[n]
      if (!c) continue
      g.fillStyle = c.track.missing ? '#b4452f' : pen
      g.save(); g.translate(x + 0.3, y - 0.7); g.rotate((((hash(c.track.id) % 100) / 100) - 0.5) * 0.02)
      line(g, hand, extra && n === rows - 1 ? `+${cuts.length - rows + 1}…` : c.track.title, 0, 0, col - 0.5, hand === 'marker' ? 3.1 : 4.7, 2.6)
      g.restore()
    }
  })
}

/** Exterior completo de la carátula: solapa, lomo y frente, más lo pegado encima. */
export function card(g: G, p: Print) {
  const { tape: t, look: k } = p, [main, , paper] = k.colors
  g.save()
  // solapa trasera: lista mínima de canciones
  const style = resolved(k.card, t), flapBg = ['lines', 'blank', 'stripes', 'band', 'jp'].includes(style) ? paper : main
  g.fillStyle = flapBg; g.fillRect(0, 0, CARD.flap + 0.5, CARD.h)
  if (style !== 'blank') {
    g.save(); g.translate(0, CARD.h); g.rotate(-Math.PI / 2)
    g.fillStyle = ink(flapBg, [main, paper])
    ;(['a', 'b'] as Side[]).forEach((s, i) => {
      const cuts = t.sides[s], x = 3 + i * (CARD.h / 2 - 1)
      UI(g, 2, 750); g.fillText(`${s.toUpperCase()}`, x, 3.4)
      const n = Math.min(cuts.length, 6)
      for (let q = 0; q < n; q++) line(g, 'archivo', q === 5 && cuts.length > 6 ? `+${cuts.length - 5}` : `${q + 1}  ${cuts[q].track.title}`, x + 3, 3.4 + q * 2.05, CARD.h / 2 - 9, 1.75, 1.5, 500)
    })
    g.restore()
  }
  g.save(); g.translate(CARD.flap + CARD.spine, 0); g.rotate(Math.PI / 2); spine(g, p); g.restore()
  g.save(); g.translate(CARD.flap + CARD.spine, 0); g.beginPath(); g.rect(0, 0, CARD.front, CARD.h); g.clip(); front(g, p); stock(g, CARD.front, CARD.h, k.wear, t.id + 'fr'); g.restore()
  drawPieces(g, k.pieces.card ?? [], p.pics)
  fold(g, CARD.flap, CARD.h, k.wear, t.id + 'f1')
  fold(g, CARD.flap + CARD.spine, CARD.h, k.wear, t.id + 'f2')
  g.restore()
}

/** Interior de la carátula: la lista de canciones bien impresa, para leerla con la caja abierta. */
export function inside(g: G, p: Print) {
  const { tape: t, look: k } = p, [main, accent, paper] = k.colors, W = CARD.front, H = CARD.h
  const bg = mix(paper, '#fffaf0', 0.4), dark = ink(bg, [main]), hand = t.kind === 'mix'
  g.save()
  g.fillStyle = bg; g.fillRect(0, 0, CARD.w, H)
  // visto por dentro el frente queda a la izquierda
  g.fillStyle = dark
  const hd = block(g, hand ? k.font : k.font, t.title, 4.5, 5, W - 9, 13, 7, 3.4)
  line(g, 'archivo', t.artist || `C-${t.length}`, 4.5, 8.8 + hd.height, W - 9, 3, 2.2, 600)
  let y = 14 + hd.height
  const total = t.sides.a.length + t.sides.b.length, dy = Math.min(5, (H - y - 16) / Math.max(4, total + 2)), z = Math.min(3, dy * 0.68)
  for (const s of ['a', 'b'] as Side[]) {
    g.fillStyle = accent; g.fillRect(4.5, y - 2.4, W - 9, 0.3)
    g.fillStyle = dark; UI(g, Math.min(3, z * 1.1), 800); g.fillText(s === 'a' ? `${p.t('side')} A` : `${p.t('side')} B`, 4.5, y + 1)
    UI(g, z * 0.9, 550); g.textAlign = 'right'; g.fillText(mmss(used(t.sides[s])), W - 4.5, y + 1); g.textAlign = 'left'
    y += dy * 1.25
    t.sides[s].forEach((c, i) => {
      g.fillStyle = c.track.missing ? '#b4452f' : dark
      UI(g, z, 500); g.fillText(String(i + 1), 4.5, y)
      line(g, hand ? 'pen' : 'archivo', c.track.title, 8.5, y, W - 23, hand ? z * 1.6 : z, z * 0.8, hand ? undefined : 550)
      UI(g, z * 0.9, 500); g.textAlign = 'right'; g.fillText(mmss(c.track.duration), W - 4.5, y); g.textAlign = 'left'
      y += dy
    })
    y += dy * 0.7
  }
  g.fillStyle = mix(bg, dark, 0.6); UI(g, 1.9, 500)
  g.fillText(`${t.catalog}  ·  ℗ ${t.year ?? new Date().getFullYear()}  ·  TAPE`, 4.5, H - 4)
  stock(g, CARD.w, H, k.wear * 0.6, t.id + 'in')
  g.restore()
}

// ————— etiqueta de la cinta —————
export function label(g: G, p: Print, side: Side) {
  const { tape: t, look: k } = p, W = LABEL.w, H = LABEL.h, [main, accent, paper] = k.colors
  const S = side.toUpperCase(), hole = LABEL.holeY - LABEL.holeH / 2, end = LABEL.holeY + LABEL.holeH / 2
  const style = k.label === 'auto' ? 'print' : k.label, hand = t.kind === 'mix'
  const f = hand ? (HAND.includes(k.font as FontId) ? k.font : 'pen') : k.font
  g.save(); g.clearRect(0, 0, W, H)
  const letter = (x: number, y: number, bg: string, fg: string) => { g.fillStyle = bg; g.beginPath(); g.arc(x, y, 4.1, 0, 7); g.fill(); g.fillStyle = fg; face(g, 'wide', 5.4); g.textAlign = 'center'; g.fillText(S, x, y + 1.95); g.textAlign = 'left' }
  if (style === 'print') {
    // impreso directamente en el plástico: sin fondo, solo tinta
    const c = ['white', 'clear', 'metal'].includes(k.shell) ? '#16130f' : k.shell === 'color' || k.shell === 'glitter' ? ink(main, ['#f7f0df'], 3) : '#f1ead9'
    g.fillStyle = c
    line(g, f, t.title, 4, 8.6, W - 16, hand ? 9 : 6.4, 3)
    line(g, 'archivo', t.artist, 4, 13.6, W - 30, 3.4, 2.4, 600)
    face(g, 'wide', 9); g.textAlign = 'right'; g.fillText(S, W - 4, 9.8); g.textAlign = 'left'
    g.fillRect(4, 36, W - 8, 0.3)
    UI(g, 2.1, 550); g.fillText(`${t.catalog}   ·   C-${t.length}   ·   ${mmss(used(t.sides[side]))}`, 4, 39.8)
    g.textAlign = 'right'; g.fillText('STEREO', W - 4, 39.8); g.textAlign = 'left'
    g.fillStyle = accent; g.fillRect(4, 35.3, 14, 1)
  } else if (style === 'chrome') {
    g.fillStyle = '#17181b'; g.fillRect(0, 0, W, H)
    g.fillStyle = main; g.fillRect(0, hole - 1, W, LABEL.holeH + 2)
    g.fillStyle = accent; g.fillRect(0, end + 1, W, 0.8)
    g.fillStyle = '#efe9db'; line(g, f, t.title, 13, 8.4, W - 18, hand ? 9 : 6, 3); line(g, 'archivo', t.artist, 13, 13.4, W - 18, 3.2, 2.3, 550)
    letter(6.6, 8.4, accent, ink(accent, ['#17181b']))
    face(g, 'wide', 4.4); g.fillText(`HX-II ${t.length}`, 4, 40.4); UI(g, 2, 550); g.textAlign = 'right'; g.fillText('HIGH POSITION · CrO₂ EQ 70µs', W - 4, 40.2); g.textAlign = 'left'
  } else if (style === 'stripe') {
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    ;[main, accent, mix(main, accent, 0.5)].forEach((c, i) => { g.fillStyle = c; g.fillRect(0, hole - 0.6 + i * 6, W, 6) })
    g.fillStyle = ink(paper, [main]); line(g, f, t.title, 4, 8.6, W - 18, hand ? 9.4 : 6.4, 3); line(g, 'archivo', t.artist, 4, 13.8, W - 18, 3.3, 2.4, 600)
    letter(W - 7, 8, main, ink(main, [paper]))
    UI(g, 2.1, 600); g.fillStyle = ink(paper, [main]); g.fillText(`C-${t.length}`, 4, 40.2); g.textAlign = 'right'; g.fillText(t.catalog, W - 4, 40.2); g.textAlign = 'left'
  } else {
    // clásica: papel, renglones y banda de color abajo
    g.fillStyle = paper; g.fillRect(0, 0, W, H)
    g.fillStyle = main; g.fillRect(0, 35.4, W, H - 35.4)
    g.fillStyle = accent; g.fillRect(0, 34.7, W, 0.9)
    if (style !== 'blank') {
      g.strokeStyle = mix(paper, main, 0.4); g.lineWidth = 0.14
      for (const y of [9.2, 15.4]) { g.beginPath(); g.moveTo(14, y); g.lineTo(W - 4, y); g.stroke() }
      g.fillStyle = hand ? ink(paper, ['#1d2a57']) : ink(paper, ['#1a1613'])
      line(g, f, t.title, 14.5, 8.3, W - 20, hand ? 8.6 : 5.4, 3); if (t.artist) line(g, 'archivo', t.artist, 14.5, 14.5, W - 20, 3.4, 2.4, 550)
      else if (hand) { UI(g, 2.4, 500); g.fillText(mmss(used(t.sides[side])), 14.5, 14.3) }
    }
    letter(7.2, 8.4, main, ink(main, [paper]))
    g.fillStyle = ink(main, [paper]); face(g, 'wide', 3.6); g.fillText(`FX ${t.length}`, 4, 40.4); UI(g, 2, 600); g.textAlign = 'right'; g.fillText('NORMAL · TYPE I · 120µs EQ', W - 4, 40.2); g.textAlign = 'left'
  }
  if (style !== 'print') stock(g, W, H, k.wear, t.id + side)
  drawPieces(g, k.pieces[side === 'a' ? 'labelA' : 'labelB'] ?? [], p.pics)
  g.restore()
}
