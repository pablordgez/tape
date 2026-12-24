/** Lo que la gente pega, escribe y dibuja encima. Todo en milímetros y siempre editable. */
import type { Piece } from '@shared/types'
import { hash, rng } from '../core/random'
import { ink, mix } from './color'
import { FONTS, type FontId } from './look'
import type { G, Img } from './print'

type Draw = (g: G) => void
interface Sticker { w: number; h: number; shape: Draw; paint: Draw }
const circle = (r: number): Draw => (g) => { g.beginPath(); g.arc(0, 0, r, 0, 7) }
const rrect = (w: number, h: number, r: number): Draw => (g) => { g.beginPath(); g.roundRect(-w / 2, -h / 2, w, h, r) }
const star = (n: number, R: number, r: number): Draw => (g) => { g.beginPath(); for (let i = 0; i < n * 2; i++) { const a = (i * Math.PI) / n - Math.PI / 2, d = i % 2 ? r : R; g.lineTo(Math.cos(a) * d, Math.sin(a) * d) } g.closePath() }
const heart: Draw = (g) => { g.beginPath(); g.moveTo(0, 7); g.bezierCurveTo(-13, -2, -7, -10, 0, -4.4); g.bezierCurveTo(7, -10, 13, -2, 0, 7); g.closePath() }
const bolt: Draw = (g) => { g.beginPath(); for (const [x, y] of [[1.5, -10], [-6, 1.4], [-1, 1.4], [-2.5, 10], [6, -2.2], [1, -2.2], [3.6, -10]]) g.lineTo(x, y); g.closePath() }
const txt = (g: G, f: FontId, s: string, z: number, y = 0) => { const q = FONTS[f]; (g as any).fontStretch = q.stretch; g.font = `${q.weight} ${z}px ${q.css}`; g.textAlign = 'center'; g.fillText(s, 0, y); g.textAlign = 'left' }

/** Hoja de pegatinas dibujada en casa. */
export const STICKERS: Record<string, Sticker> = {
  smile: { w: 18, h: 18, shape: circle(8.4), paint: (g) => { circle(8.4)(g); g.fillStyle = '#ffd23f'; g.fill(); g.fillStyle = '#241c10'; for (const x of [-2.7, 2.7]) { g.beginPath(); g.ellipse(x, -2, 1, 2, 0, 0, 7); g.fill() } g.strokeStyle = '#241c10'; g.lineWidth = 0.95; g.lineCap = 'round'; g.beginPath(); g.arc(0, 0.2, 5, 0.3, Math.PI - 0.3); g.stroke() } },
  star: { w: 20, h: 20, shape: star(5, 10, 4.6), paint: (g) => { star(5, 10, 4.6)(g); g.fillStyle = '#e4572e'; g.fill(); star(5, 6.3, 2.9)(g); g.fillStyle = '#ffc857'; g.fill() } },
  heart: { w: 20, h: 18, shape: heart, paint: (g) => { heart(g); g.fillStyle = '#d7263d'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 1.1; g.lineCap = 'round'; g.beginPath(); g.arc(-4.2, -2.6, 2.7, 3.1, 4.4); g.stroke() } },
  bolt: { w: 14, h: 21, shape: bolt, paint: (g) => { bolt(g); g.fillStyle = '#17bebb'; g.fill(); g.save(); g.clip(); g.fillStyle = '#0c7f86'; g.fillRect(1, -12, 9, 24); g.restore() } },
  rainbow: { w: 24, h: 13, shape: (g) => { g.beginPath(); g.arc(0, 6, 11.5, Math.PI, 0); g.closePath() }, paint: (g) => { ['#d7263d', '#f46036', '#ffc857', '#2a9d8f', '#1b4965'].forEach((c, i) => { g.strokeStyle = c; g.lineWidth = 1.75; g.beginPath(); g.arc(0, 6, 10.6 - i * 1.7, Math.PI, 0); g.stroke() }) } },
  cassette: { w: 24, h: 16, shape: rrect(23, 15, 1.6), paint: (g) => { rrect(23, 15, 1.6)(g); g.fillStyle = '#2b2d42'; g.fill(); g.fillStyle = '#f4ead5'; rrect(19, 9, 1)(g); g.translate(0, -1.2); g.fill(); g.fillStyle = '#ef8354'; g.fillRect(-9.5, 1.6, 19, 1.4); g.fillStyle = '#2b2d42'; rrect(12, 4.2, 2.1)(g); g.fill(); g.fillStyle = '#fff'; for (const x of [-3.6, 3.6]) { g.beginPath(); g.arc(x, 0, 1.3, 0, 7); g.fill() } g.translate(0, 1.2) } },
  flower: { w: 20, h: 20, shape: (g) => { g.beginPath(); for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.moveTo(Math.cos(a) * 5.4 + 4.2, Math.sin(a) * 5.4); g.arc(Math.cos(a) * 5.4, Math.sin(a) * 5.4, 4.2, 0, 7) } }, paint: (g) => { g.fillStyle = '#f7f1e3'; STICKERS.flower.shape(g); g.fill(); g.fillStyle = '#ff7f51'; for (let i = 0; i < 6; i++) { const a = (i * Math.PI) / 3; g.beginPath(); g.arc(Math.cos(a) * 5.4, Math.sin(a) * 5.4, 3.4, 0, 7); g.fill() } g.fillStyle = '#ffd23f'; circle(3.4)(g); g.fill() } },
  eye: { w: 24, h: 13, shape: (g) => { g.beginPath(); g.moveTo(-11.5, 0); g.quadraticCurveTo(0, -11.5, 11.5, 0); g.quadraticCurveTo(0, 11.5, -11.5, 0) }, paint: (g) => { STICKERS.eye.shape(g); g.fillStyle = '#fdf6e6'; g.fill(); g.strokeStyle = '#1c1b2b'; g.lineWidth = 0.9; g.stroke(); g.fillStyle = '#3d348b'; circle(4.4)(g); g.fill(); g.fillStyle = '#0e0d18'; circle(2.3)(g); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(-1.4, -1.6, 0.9, 0, 7); g.fill() } },
  play: { w: 18, h: 18, shape: circle(8.4), paint: (g) => { circle(8.4)(g); g.fillStyle = '#386641'; g.fill(); g.fillStyle = '#f6f1e1'; g.beginPath(); g.moveTo(-2.7, -4.4); g.lineTo(4.8, 0); g.lineTo(-2.7, 4.4); g.closePath(); g.fill() } },
  saturn: { w: 25, h: 17, shape: (g) => { g.beginPath(); g.ellipse(0, 0, 12, 4.2, -0.35, 0, 7); g.arc(0, 0, 7, 0, 7) }, paint: (g) => { g.strokeStyle = '#e9c46a'; g.lineWidth = 1.5; g.beginPath(); g.ellipse(0, 0, 11, 3.2, -0.35, Math.PI, 0); g.stroke(); g.fillStyle = '#7b2cbf'; circle(6.4)(g); g.fill(); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(-6, -2.6, 12, 1.3); g.beginPath(); g.ellipse(0, 0, 11, 3.2, -0.35, 0, Math.PI); g.stroke() } },
  loud: { w: 28, h: 12, shape: rrect(27, 11, 2), paint: (g) => { rrect(27, 11, 2)(g); g.fillStyle = '#ffd23f'; g.fill(); g.fillStyle = '#141210'; txt(g, 'wide', 'PLAY LOUD', 3.6, 1.35); g.fillRect(-12, 3, 24, 0.7); g.fillRect(-12, -3.8, 24, 0.7) } },
  love: { w: 26, h: 12, shape: rrect(25, 11, 5.5), paint: (g) => { rrect(25, 11, 5.5)(g); g.fillStyle = '#f7a1b5'; g.fill(); g.fillStyle = '#8c1c3a'; txt(g, 'shrikhand', 'para ti', 5.6, 1.9) } },
  summer: { w: 24, h: 24, shape: star(16, 11.5, 10), paint: (g) => { star(16, 11.5, 10)(g); g.fillStyle = '#f46036'; g.fill(); g.fillStyle = '#fff3d6'; txt(g, 'righteous', 'VERANO', 4, -0.6); txt(g, 'righteous', "'89", 6, 5.4) } },
  noerase: { w: 30, h: 11, shape: rrect(29, 10, 1), paint: (g) => { rrect(29, 10, 1)(g); g.fillStyle = '#d7263d'; g.fill(); g.fillStyle = '#fff'; txt(g, 'narrow', 'NO GRABAR ENCIMA', 3.7, 1.3) } }
}
export const STICKER_IDS = Object.keys(STICKERS)
export const DYMO = ['#1b1b1d', '#b3261e', '#1f5fa8', '#2e7d4f', '#e0a100', '#c65a9c']
export const WASHI = ['#e76f51', '#2a9d8f', '#f4d35e', '#6d597a', '#f7a1b5', '#335c67']

function shadow(g: G, on: boolean) { g.shadowColor = on ? 'rgba(20,10,0,.42)' : 'transparent'; const s = Math.abs(g.getTransform().a) + Math.abs(g.getTransform().b); g.shadowBlur = on ? s * 0.7 : 0; g.shadowOffsetX = on ? s * 0.12 : 0; g.shadowOffsetY = on ? s * 0.3 : 0 }

export function sticker(g: G, id: string) {
  const s = STICKERS[id]
  if (!s) return
  g.lineJoin = 'round'
  shadow(g, true)
  s.shape(g); g.fillStyle = g.strokeStyle = '#fffdf7'; g.lineWidth = 1.9; g.stroke()
  shadow(g, false)
  s.shape(g); g.fill()
  g.save(); s.paint(g); g.restore()
  // brillo de vinilo
  g.save(); s.shape(g); g.clip(); const k = g.createLinearGradient(-s.w / 2, -s.h / 2, s.w / 2, s.h / 2); k.addColorStop(0, 'rgba(255,255,255,.28)'); k.addColorStop(0.42, 'rgba(255,255,255,.05)'); k.addColorStop(1, 'rgba(0,0,0,.08)'); g.fillStyle = k; g.fillRect(-s.w, -s.h, s.w * 2, s.h * 2); g.restore()
}

/** Tamaño de una pieza en milímetros, sin escala. */
export function sizeOf(p: Piece): [number, number] {
  if (p.kind === 'sticker') { const s = STICKERS[p.sheet]; return s ? [s.w + 2, s.h + 2] : [10, 10] }
  if (p.kind === 'photo') { const w = 26; return p.cut === 'polaroid' ? [w + 3, w + 9] : [w, w / (p.cut === 'round' ? 1 : p.ratio)] }
  if (p.kind === 'dymo') return [Math.max(8, p.text.length * 4.1 + 5), 8.4]
  if (p.kind === 'washi') return [p.len, 9]
  if (p.kind === 'text') return [Math.max(6, measure(p.text, p.font)), 8]
  return [0, 0]
}
let probe: G | null = null
function measure(s: string, f: string) {
  probe ??= document.createElement('canvas').getContext('2d')!
  const q = FONTS[f as FontId] ?? FONTS.pen
  probe.font = `${q.weight} 80px ${q.css}`
  return Math.max(...s.split('\n').map((l) => probe!.measureText(l).width)) / 10
}

export function drawPiece(g: G, p: Piece, pics: Map<string, Img>) {
  g.save()
  if (p.kind === 'ink') { drawInk(g, p); g.restore(); return }
  g.translate(p.x, p.y); g.rotate(p.rot); g.scale(p.scale, p.scale)
  if (p.kind === 'sticker') sticker(g, p.sheet)
  else if (p.kind === 'photo') {
    const img = pics.get(p.src), [w, h] = sizeOf(p)
    shadow(g, true); g.fillStyle = '#fbf7ec'
    if (p.cut === 'round') { circle(w / 2 + 0.8)(g); g.fill(); shadow(g, false); circle(w / 2)(g); g.clip() }
    else { g.fillRect(-w / 2 - (p.cut === 'square' ? 0.9 : 0), -h / 2 - (p.cut === 'square' ? 0.9 : 0), w + (p.cut === 'square' ? 1.8 : 0), h + (p.cut === 'square' ? 1.8 : 0)); shadow(g, false) }
    const [iw, ih, ix, iy] = p.cut === 'polaroid' ? [26, 26, -13, -h / 2 + 1.6] : [w, h, -w / 2, -h / 2]
    if (img) { const k = Math.max(iw / img.width, ih / img.height), sw = iw / k, sh = ih / k; g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, ix, iy, iw, ih) } else { g.fillStyle = '#8b8478'; g.fillRect(ix, iy, iw, ih) }
    if (p.cut === 'polaroid') { const v = g.createRadialGradient(0, iy + 13, 6, 0, iy + 13, 19); v.addColorStop(0, 'rgba(255,220,150,.05)'); v.addColorStop(1, 'rgba(60,30,10,.34)'); g.fillStyle = v; g.fillRect(ix, iy, iw, ih) }
  } else if (p.kind === 'dymo') {
    // cinta rotulada en relieve: las letras blanquean donde el plástico se estira
    const [w, h] = sizeOf(p), r = rng(p.text)
    shadow(g, true); g.fillStyle = p.color; g.beginPath(); g.moveTo(-w / 2, -h / 2); g.lineTo(w / 2, -h / 2 + 0.1); g.lineTo(w / 2 - 0.12, h / 2); g.lineTo(-w / 2 + 0.1, h / 2 - 0.08); g.closePath(); g.fill(); shadow(g, false)
    const s = g.createLinearGradient(0, -h / 2, 0, h / 2); s.addColorStop(0, 'rgba(255,255,255,.34)'); s.addColorStop(0.16, 'rgba(255,255,255,.05)'); s.addColorStop(0.8, 'rgba(0,0,0,.05)'); s.addColorStop(1, 'rgba(0,0,0,.3)'); g.fillStyle = s; g.fillRect(-w / 2, -h / 2, w, h)
    ;(g as any).fontStretch = 'normal'; g.font = "700 5.4px 'Archivo Variable'"; g.textAlign = 'center'
    ;[...p.text.toUpperCase()].forEach((c, i) => { const x = -w / 2 + 4.5 + i * 4.1, y = 1.95 + (r() - 0.5) * 0.35; g.fillStyle = 'rgba(0,0,0,.35)'; g.fillText(c, x + 0.18, y + 0.25); g.fillStyle = `rgba(255,255,255,${0.84 + r() * 0.16})`; g.fillText(c, x, y) })
    g.textAlign = 'left'
  } else if (p.kind === 'text') {
    const f = FONTS[p.font as FontId] ?? FONTS.pen; (g as any).fontStretch = f.stretch; g.font = `${f.weight} 8px ${f.css}`; g.fillStyle = p.color; g.textAlign = 'center'
    const ls = p.text.split('\n'); ls.forEach((l, i) => g.fillText(l, 0, 2.6 + (i - (ls.length - 1) / 2) * 7.6)); g.textAlign = 'left'
  } else if (p.kind === 'washi') {
    const [w, h] = sizeOf(p), r = rng(p.id)
    g.beginPath(); for (let y = -h / 2, i = 0; y <= h / 2; y += h / 9, i++) g.lineTo(-w / 2 + (i % 2) * 0.55 + r() * 0.2, y); for (let y = h / 2, i = 0; y >= -h / 2; y -= h / 9, i++) g.lineTo(w / 2 - (i % 2) * 0.55 - r() * 0.2, y); g.closePath()
    shadow(g, true); g.globalAlpha = 0.84; g.fillStyle = p.color; g.fill(); shadow(g, false); g.clip()
    g.fillStyle = g.strokeStyle = mix(p.color, ink(p.color, []), 0.32); g.lineWidth = 0.9
    const n = p.pattern % 4
    for (let x = -w / 2 - h; x < w / 2 + h; x += n === 1 ? 3 : 3.6) {
      if (n === 0) { g.beginPath(); g.moveTo(x, h / 2); g.lineTo(x + h, -h / 2); g.stroke() }
      if (n === 1) for (let y = -3; y <= 3; y += 3) { g.beginPath(); g.arc(x + (y ? 1.5 : 0), y, 0.55, 0, 7); g.fill() }
      if (n === 2) { g.fillRect(x, -h / 2, 1.2, h) }
      if (n === 3) { g.beginPath(); g.moveTo(x, 2); g.lineTo(x + 1.8, -2); g.lineTo(x + 3.6, 2); g.stroke() }
    }
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(-w / 2, -h / 2, w, h * 0.3)
  }
  g.restore()
}

function drawInk(g: G, p: Extract<Piece, { kind: 'ink' }>) {
  const q = p.pts
  if (q.length < 3) return
  g.lineCap = g.lineJoin = 'round'
  g.strokeStyle = p.color
  // pts: x, y, presión
  if (p.tool === 'marker') { g.globalAlpha = 0.93; g.lineWidth = p.size; path(g, q); g.stroke(); g.globalAlpha = 0.22; g.lineWidth = p.size * 0.72; g.strokeStyle = mix(p.color.slice(0, 7), '#000000', 0.35); g.stroke(); return }
  const r = rng(hash(p.id))
  for (let i = 3; i < q.length; i += 3) {
    g.lineWidth = p.size * (0.45 + 0.75 * q[i + 2])
    g.globalAlpha = p.tool === 'chalk' ? 0.35 + r() * 0.5 : 0.9
    g.beginPath(); g.moveTo(q[i - 3], q[i - 2]); g.lineTo(q[i], q[i + 1]); g.stroke()
  }
  if (p.tool === 'pen' && q.length < 7) { g.beginPath(); g.arc(q[0], q[1], p.size * 0.6, 0, 7); g.fillStyle = p.color; g.fill() }
}
function path(g: G, q: number[]) {
  g.beginPath(); g.moveTo(q[0], q[1])
  if (q.length === 3) { g.lineTo(q[0] + 0.01, q[1]); return }
  for (let i = 3; i < q.length - 3; i += 3) g.quadraticCurveTo(q[i], q[i + 1], (q[i] + q[i + 3]) / 2, (q[i + 1] + q[i + 4]) / 2)
  g.lineTo(q[q.length - 3], q[q.length - 2])
}
export const drawPieces = (g: G, list: Piece[], pics: Map<string, Img>) => { for (const p of list) drawPiece(g, p, pics) }

/** Pieza superior bajo un punto (mm), o null. */
export function hitPiece(list: Piece[], x: number, y: number): Piece | null {
  for (let i = list.length - 1; i >= 0; i--) {
    const p = list[i]
    if (p.kind === 'ink') { for (let k = 0; k < p.pts.length; k += 3) if (Math.hypot(p.pts[k] - x, p.pts[k + 1] - y) < p.size * 0.5 + 0.8) return p; continue }
    const [w, h] = sizeOf(p), dx = x - p.x, dy = y - p.y, c = Math.cos(-p.rot), s = Math.sin(-p.rot)
    if (Math.abs((dx * c - dy * s) / p.scale) < w / 2 + 1 && Math.abs((dx * s + dy * c) / p.scale) < h / 2 + 1) return p
  }
  return null
}
