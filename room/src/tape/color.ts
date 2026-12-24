/** Color de imprenta: elegir tintas que se lean sobre el papel que toque. */
export type RGB = [number, number, number]
export const hex = (c: string): RGB => { const n = parseInt(c.slice(1, 7), 16); return [n >> 16, (n >> 8) & 255, n & 255] }
export const css = (c: RGB) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
export const lum = (c: string) => { const [r, g, b] = hex(c).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05) }
export const mix = (a: string, b: string, t: number) => { const x = hex(a), y = hex(b); return css([0, 1, 2].map((i) => x[i] + (y[i] - x[i]) * t) as RGB) }
export const sat = (c: string) => { const v = hex(c), mx = Math.max(...v), mn = Math.min(...v); return mx ? (mx - mn) / mx : 0 }
export const hue = (c: string) => { const [r, g, b] = hex(c), mx = Math.max(r, g, b), d = mx - Math.min(r, g, b); if (!d) return 0; const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return h * 60 }

/** La primera tinta que contrasta lo bastante; si ninguna, blanco o negro. */
export function ink(bg: string, prefer: string[], min = 4.5) {
  for (const p of prefer) if (contrast(bg, p) >= min) return p
  return contrast(bg, '#14110f') > contrast(bg, '#fbf6ea') ? '#14110f' : '#fbf6ea'
}
