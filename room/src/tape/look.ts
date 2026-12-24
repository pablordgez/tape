import type { CardStyle, LabelStyle, Look, ShellStyle } from '@shared/types'
import { pick, rng } from '../core/random'
import { css, hex, lum, mix, sat, type RGB } from './color'
import type { Tape } from './model'

export const FONTS = {
  archivo: { css: "'Archivo Variable'", weight: 800, stretch: 'normal' },
  wide: { css: "'Archivo Variable'", weight: 800, stretch: 'extra-expanded' },
  narrow: { css: "'Archivo Variable'", weight: 800, stretch: 'extra-condensed' },
  bebas: { css: "'Bebas Neue'", weight: 400, stretch: 'normal' },
  fraunces: { css: "'Fraunces Variable'", weight: 800, stretch: 'normal' },
  abril: { css: "'Abril Fatface'", weight: 400, stretch: 'normal' },
  righteous: { css: "'Righteous'", weight: 400, stretch: 'normal' },
  monoton: { css: "'Monoton'", weight: 400, stretch: 'normal' },
  shrikhand: { css: "'Shrikhand'", weight: 400, stretch: 'normal' },
  audiowide: { css: "'Audiowide'", weight: 400, stretch: 'normal' },
  courier: { css: "'Courier Prime'", weight: 700, stretch: 'normal' },
  marker: { css: "'Permanent Marker'", weight: 400, stretch: 'normal' },
  pen: { css: "'Reenie Beanie'", weight: 400, stretch: 'normal' },
  neat: { css: "'Nothing You Could Do'", weight: 400, stretch: 'normal' }
} as const
export type FontId = keyof typeof FONTS
export const HAND: FontId[] = ['pen', 'marker', 'neat']

/** Combinaciones para discos sin carátula y para mixtapes: tintas planas de imprenta barata. */
export const SCHEMES: [string, string, string][] = [
  ['#1f4e5f', '#f2a541', '#f4ead5'], ['#c8452d', '#f3d9a4', '#fbf3e2'], ['#2b2d42', '#ef8354', '#f0efeb'], ['#386641', '#f2c14e', '#f6f1e1'],
  ['#6a3d7c', '#f7a072', '#f6e9ea'], ['#0f6e6e', '#ff7f51', '#f3efe0'], ['#a4243b', '#d8c99b', '#f7f1e3'], ['#22577a', '#ffd166', '#eef4f1'],
  ['#3a3335', '#d81e5b', '#f5efe6'], ['#7a4419', '#e6b566', '#f8efdc']
]

export function defaultLook(t: Tape, scheme = 0): Look {
  const r = rng(t.album?.id ?? t.id)
  if (t.kind === 'mix') {
    const s = SCHEMES[Math.floor(r() * SCHEMES.length + scheme) % SCHEMES.length]
    return { card: 'lines', label: 'classic', shell: pick(r, ['black', 'clear', 'smoke', 'white'] as ShellStyle[]), colors: [...s], font: pick(r, HAND), wear: 0.15 + r() * 0.25, tray: 'clear', pieces: {} }
  }
  const pal = t.album?.palette ?? []
  const has = !!t.album?.art && pal.length > 0
  const colors: [string, string, string] = has ? fromPalette(pal) : [...pick(r, SCHEMES)]
  const card: CardStyle = has ? pick(r, ['art', 'art', 'bleed', 'band', 'jp', 'grid', 'art', 'stripes'] as CardStyle[]) : pick(r, ['type', 'stripes', 'type'] as CardStyle[])
  const label: LabelStyle = pick(r, ['print', 'print', 'stripe', 'classic', 'chrome'] as LabelStyle[])
  const shell: ShellStyle = pick(r, ['black', 'black', 'white', 'smoke', 'clear', 'color', 'black'] as ShellStyle[])
  const font = pick(r, ['archivo', 'wide', 'narrow', 'bebas', 'fraunces', 'abril', 'righteous', 'audiowide', 'fraunces', 'wide'] as FontId[])
  return { card, label, shell, colors, font, wear: 0.1 + r() ** 2 * 0.6, tray: pick(r, ['clear', 'clear', 'black', 'white'] as const), pieces: {} }
}

function fromPalette(p: string[]): [string, string, string] {
  const byInk = [...p].sort((a, b) => sat(b) * (1 - Math.abs(lum(b) - 0.18)) - sat(a) * (1 - Math.abs(lum(a) - 0.18)))
  let main = byInk[0]
  // demasiado claro para fondo de lomo: baja la tinta
  if (lum(main) > 0.42) main = mix(main, '#1a1410', 0.42)
  const accent = byInk.find((c) => c !== byInk[0] && Math.abs(lum(c) - lum(main)) > 0.12) ?? (lum(main) < 0.2 ? '#f0c987' : '#2a2320')
  const light = [...p].sort((a, b) => lum(b) - lum(a))[0]
  const v = hex(light), m = Math.max(...v)
  const paper = mix(css(v.map((x) => (x / (m || 1)) * 255) as RGB), '#fbf5e8', 0.72)
  return [main, accent, paper]
}

export const lookOf = (t: Tape, saved?: Look): Look => (saved ? { ...defaultLook(t), ...saved } : defaultLook(t))
