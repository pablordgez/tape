/** Imágenes: almacén privado, miniaturas bajo demanda y paleta dominante. */
import { nativeImage } from 'electron'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

export class Pictures {
  private jobs = new Map<string, Promise<Buffer | null>>()
  constructor(readonly dir: string, private thumbs: string) {}

  has(hash: string) { return /^[\w-]+$/.test(hash) && existsSync(join(this.dir, hash)) }

  async keep(data: Buffer) {
    const h = createHash('sha1').update(data).digest('hex').slice(0, 24)
    await writeFile(join(this.dir, h), data)
    return h
  }

  /** JPEG de lado máximo `size`, en caché de disco. */
  get(hash: string, size: number) {
    if (!/^[\w-]+$/.test(hash)) return Promise.resolve(null)
    const key = `${hash}_${size}`
    let j = this.jobs.get(key)
    if (!j) {
      j = this.make(hash, size, join(this.thumbs, key)).finally(() => this.jobs.delete(key))
      this.jobs.set(key, j)
    }
    return j
  }
  private async make(hash: string, size: number, cached: string) {
    try { return await readFile(cached) } catch { /* aún no existe */ }
    try {
      const raw = await readFile(join(this.dir, hash))
      const img = nativeImage.createFromBuffer(raw)
      if (img.isEmpty()) return raw
      const { width: w, height: h } = img.getSize()
      if (Math.max(w, h) <= size) return raw
      const small = img.resize(w > h ? { width: size, quality: 'best' } : { height: size, quality: 'best' })
      const out = small.toJPEG(90)
      void writeFile(cached, out).catch(() => {})
      return out
    } catch { return null }
  }

  /** Cinco colores con carácter: agrupa por tono y premia la saturación frente a los grises de fondo. */
  async palette(hash: string): Promise<string[]> {
    const b = await this.get(hash, 256)
    if (!b) return []
    const img = nativeImage.createFromBuffer(b)
    if (img.isEmpty()) return []
    const px = img.resize({ width: 40, height: 40, quality: 'good' }).toBitmap()
    return dominant(px)
  }
}

export function dominant(bgra: Uint8Array): string[] {
  const bins = new Map<number, { r: number; g: number; b: number; n: number }>()
  for (let i = 0; i < bgra.length; i += 4) {
    const b = bgra[i], g = bgra[i + 1], r = bgra[i + 2]
    const k = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4)
    const e = bins.get(k)
    if (e) { e.r += r; e.g += g; e.b += b; e.n++ } else bins.set(k, { r, g, b, n: 1 })
  }
  const list = [...bins.values()].map((e) => {
    const r = e.r / e.n, g = e.g / e.n, b = e.b / e.n, mx = Math.max(r, g, b), mn = Math.min(r, g, b)
    return { r, g, b, n: e.n, w: e.n * (0.35 + (mx ? (mx - mn) / mx : 0) * 1.4) }
  }).sort((a, b) => b.w - a.w)
  const out: typeof list = []
  for (const min of [70, 45, 24]) for (const c of list) {
    if (out.length >= 5) break
    if (out.every((o) => Math.hypot(o.r - c.r, o.g - c.g, o.b - c.b) > min)) out.push(c)
  }
  return out.map((c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''))
}
