/** Búsqueda opcional de carátulas (MusicBrainz + Cover Art Archive). Nada sale de aquí sin permiso explícito. */
import type { ArtCandidate } from '../shared/types'

const UA = { 'User-Agent': 'Tape/2.0 (reproductor local; https://github.com/pablordgez/tape)' }
let last = 0
/** MusicBrainz pide como mucho una petición por segundo. */
async function polite(url: string) {
  const wait = last + 1100 - Date.now()
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
  last = Date.now()
  const r = await fetch(url, { headers: { ...UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) })
  if (!r.ok) throw new Error(`MusicBrainz respondió ${r.status}`)
  return r.json() as Promise<any>
}
const q = (s: string) => `"${s.replace(/[\\"]/g, '\\$&')}"`

export async function searchCovers(artist: string, title: string): Promise<ArtCandidate[]> {
  const query = encodeURIComponent(`release:${q(title)}${artist ? ` AND artist:${q(artist)}` : ''}`)
  const data = await polite(`https://musicbrainz.org/ws/2/release/?query=${query}&limit=20&fmt=json`)
  const seen = new Set<string>()
  const list = (data.releases ?? []).filter((r: any) => {
    const g = r['release-group']?.id ?? r.id
    if (seen.has(g)) return false
    seen.add(g)
    return true
  }).slice(0, 10)
  const out = await Promise.all(list.map(async (r: any): Promise<ArtCandidate | null> => {
    try {
      const g = r['release-group']?.id
      const base = g ? `https://coverartarchive.org/release-group/${g}` : `https://coverartarchive.org/release/${r.id}`
      const a = await fetch(base, { headers: { ...UA, Accept: 'application/json' }, signal: AbortSignal.timeout(12000) })
      if (!a.ok) return null
      const j = (await a.json()) as any
      const front = j.images.find((i: any) => i.front) ?? j.images[0]
      if (!front) return null
      const https = (u: string) => u.replace(/^http:/, 'https:')
      const thumb = await fetchImage(https(front.thumbnails['250'] ?? front.thumbnails.small ?? front.image))
      return {
        id: String(front.id), thumb: `data:image/jpeg;base64,${thumb.toString('base64')}`, full: https(front.thumbnails['1200'] ?? front.thumbnails['500'] ?? front.image),
        title: r.title, artist: (r['artist-credit'] ?? []).map((c: any) => c.name + (c.joinphrase ?? '')).join(''), year: r.date?.slice(0, 4), score: Number(r.score ?? 0), page: `https://musicbrainz.org/release/${r.id}`
      }
    } catch { return null }
  }))
  return out.filter((c): c is ArtCandidate => !!c)
}

export async function fetchImage(url: string) {
  const host = new URL(url).hostname
  if (!/(^|\.)(coverartarchive\.org|archive\.org)$/.test(host)) throw new Error('Origen de imagen no permitido')
  const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) })
  if (!r.ok) throw new Error(`Descarga fallida (${r.status})`)
  const b = Buffer.from(await r.arrayBuffer())
  if (b.length > 15e6) throw new Error('Imagen demasiado grande')
  return b
}
