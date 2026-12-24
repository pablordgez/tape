/** Carga y caché de imágenes para imprimir. Pocas grandes, muchas pequeñas. */
import type { Look } from '@shared/types'
import type { Tape } from './model'
import type { Img, Print } from './print'

const cache = new Map<string, Promise<Img | null>>()
const LIMIT = 260

export function image(url: string): Promise<Img | null> {
  let p = cache.get(url)
  if (p) { cache.delete(url); cache.set(url, p); return p }
  p = fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then((b) => createImageBitmap(b)).catch(() => null)
  cache.set(url, p)
  if (cache.size > LIMIT) { const [k, old] = cache.entries().next().value!; cache.delete(k); void old.then((i) => setTimeout(() => (i as ImageBitmap | null)?.close?.(), 4000)) }
  return p
}
export const forget = (prefix: string) => { for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k) }

export async function printOf(tape: Tape, look: Look, size: number, t: (k: string) => string): Promise<Print> {
  const art = tape.album?.art ? await image(`${tape.album.art}?s=${size}`) : null
  const pics = new Map<string, Img>()
  for (const list of Object.values(look.pieces)) for (const p of list ?? []) if (p.kind === 'photo') { const i = await image(`${p.src}?s=768`); if (i) pics.set(p.src, i) }
  return { tape, look, art, pics, t }
}
