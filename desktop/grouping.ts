/** De filas sueltas a discos. Función pura para poder probarla sin base de datos. */
import { createHash } from 'node:crypto'
import { basename, dirname } from 'node:path'
import type { Album, Track } from '../shared/types'

export interface Row {
  id: string; path: string; art: string | null; title: string; artist: string; album: string; albumArtist: string
  year: number | null; genre: string | null; no: number; disc: number; duration: number; codec: string; rate: number
  bits: number | null; channels: number; comp: number; missing: number; added: number
}

const DISC = /\s*[([-]?\s*(?:cd|disc|disk|disco)\s*#?\s*(\d{1,2})(?:\s*(?:of|de|\/)\s*\d+)?\s*[)\]]?\s*$/i
export const norm = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
const idOf = (s: string) => createHash('sha1').update(s).digest('base64url').slice(0, 16)
const mode = <T>(a: T[]) => { const m = new Map<T, number>(); for (const x of a) m.set(x, (m.get(x) ?? 0) + 1); return [...m].sort((x, y) => y[1] - x[1])[0]?.[0] }

/** Carpeta que da nombre al disco: ignora subcarpetas "CD1", "Disc 2"... */
function home(path: string) {
  const d = dirname(path)
  return /^(?:cd|disc|disk|disco)\s*\d{1,2}$/i.test(basename(d)) ? dirname(d) : d
}

export function groupAlbums(rows: Row[], various: string, unknown: string): Omit<Album, 'art' | 'palette'>[] & { artOf?: Map<string, string | null> } {
  const groups = new Map<string, Row[]>()
  for (const r of rows) {
    const m = DISC.exec(r.album)
    const album = m ? r.album.slice(0, m.index) : r.album
    if (m && r.disc <= 1) r.disc = Number(m[1])
    const dir = home(r.path)
    let key: string
    if (!album) key = `dir|${dir}`
    else if (r.albumArtist && !/^(various|varios|va\b|v\.a\.)/i.test(r.albumArtist)) key = `tag|${norm(r.albumArtist)}|${norm(album)}`
    // sin artista de álbum: mismo título en la misma carpeta es un recopilatorio
    else key = `dirtag|${dir}|${norm(album)}`
    const g = groups.get(key)
    if (g) g.push(r)
    else groups.set(key, [r])
  }
  const artOf = new Map<string, string | null>()
  const out: Omit<Album, 'art' | 'palette'>[] = []
  const byName = new Map<string, number>()
  for (const [key, g] of groups) {
    const loose = key.startsWith('dir|')
    g.sort((a, b) => a.disc - b.disc || a.no - b.no || a.path.localeCompare(b.path, undefined, { numeric: true }))
    const artists = new Set(g.map((r) => norm(r.artist)).filter(Boolean))
    const main = mode(g.map((r) => r.albumArtist).filter(Boolean)) ?? (artists.size > 1 ? (artists.size > g.length * 0.4 || g.some((r) => r.comp) ? various : mode(g.map((r) => r.artist).filter(Boolean))!) : g[0].artist)
    const title = loose ? basename(home(g[0].path)) || unknown : mode(g.map((r) => r.album.replace(DISC, '').trim() || r.album))!
    // la misma obra en dos carpetas distintas no debe pisarse el identificador
    let id = idOf(loose ? key : `${norm(main || unknown)}|${norm(title)}`)
    const n = (byName.get(id) ?? 0) + 1
    byName.set(id, n)
    if (n > 1) id = idOf(`${id}|${key}`)
    const tracks: Track[] = g.map((r) => ({
      id: r.id, title: r.title, artist: r.artist || main || unknown, album: title, albumArtist: main || unknown, duration: r.duration,
      no: r.no, disc: r.disc, codec: r.codec, sampleRate: r.rate, bits: r.bits ?? undefined, channels: r.channels, missing: r.missing ? true : undefined
    }))
    artOf.set(id, mode(g.map((r) => r.art).filter((a): a is string => !!a)) ?? null)
    out.push({ id, title, artist: main || unknown, year: mode(g.map((r) => r.year).filter((y): y is number => !!y)), genre: mode(g.map((r) => r.genre).filter((x): x is string => !!x)), tracks, addedAt: Math.min(...g.map((r) => r.added)), loose: loose || undefined })
  }
  return Object.assign(out, { artOf })
}
