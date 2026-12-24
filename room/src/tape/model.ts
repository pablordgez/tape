/** Reglas de la cinta: longitudes reales, caras, y canciones que nunca se cortan. */
import { TAPE_LENGTHS, type Album, type Look, type Mixtape, type TapeState, type Track } from '@shared/types'
import { hash } from '../core/random'

export type Side = 'a' | 'b'
export interface Cut { track: Track; start: number; end: number }

export interface Tape {
  id: string
  kind: 'album' | 'mix'
  /** Disco del que sale, si es de álbum. */
  album?: Album
  mix?: Mixtape
  title: string
  artist: string
  year?: number
  /** Volumen dentro de un juego de varias cintas. */
  vol: number
  vols: number
  /** Minutos totales. Más de 120 solo si una canción suelta no cabe en ninguna cinta real. */
  length: number
  sides: Record<Side, Cut[]>
  catalog: string
  missing: number
}

/** Un segundo de guía transparente antes de la música, como mandan los cánones. */
export const LEAD = 1.2
export const sideSeconds = (length: number) => (length / 2) * 60
export const used = (cuts: Cut[]) => cuts.at(-1)?.end ?? 0

export function layout(tracks: Track[]): Cut[] {
  let t = LEAD
  return tracks.map((track) => { const c = { track, start: t, end: t + track.duration }; t = c.end; return c })
}
const sum = (t: Track[]) => t.reduce((s, x) => s + x.duration, tracksLead(t))
const tracksLead = (t: Track[]) => (t.length ? LEAD : 0)

/** Mejor corte entre caras sin partir canciones: el que deja la cara larga lo más corta posible. */
export function bestSplit(tracks: Track[]): { at: number; longest: number } {
  let best = { at: tracks.length, longest: sum(tracks) }
  for (let i = 1; i < tracks.length; i++) {
    const l = Math.max(sum(tracks.slice(0, i)), sum(tracks.slice(i)))
    if (l < best.longest) best = { at: i, longest: l }
  }
  return best
}

export const smallest = (longest: number) => TAPE_LENGTHS.find((l) => sideSeconds(l) >= longest)

/** Reparte un disco en el mínimo de cintas, cada una en la medida más corta que lo admite. */
export function allocate(tracks: Track[]): { length: number; a: Track[]; b: Track[] }[] {
  const out: { length: number; a: Track[]; b: Track[] }[] = []
  let i = 0
  while (i < tracks.length) {
    let n = 0
    let fit: { at: number; length: number } | null = null
    // el prefijo más largo que aún cabe en una cinta de 120
    for (let k = 1; i + k <= tracks.length; k++) {
      const s = bestSplit(tracks.slice(i, i + k)), l = smallest(s.longest)
      if (!l) break
      n = k
      fit = { at: s.at, length: l }
    }
    if (!fit) {
      // una sola canción más larga que cualquier cara: cinta a medida
      const t = tracks[i]
      out.push({ length: Math.ceil((t.duration + LEAD) / 60) * 2, a: [t], b: [] })
      i++
      continue
    }
    const part = tracks.slice(i, i + n)
    out.push({ length: fit.length, a: part.slice(0, fit.at), b: part.slice(fit.at) })
    i += n
  }
  return out
}

const CATALOG = ['TP', 'CAS', 'MC', 'KZ', 'SR', 'ZL']
export const catalogOf = (id: string) => { const h = hash(id); return `${CATALOG[h % CATALOG.length]}-${String(1000 + (h >>> 8) % 9000)}` }

export function tapesOfAlbum(a: Album): Tape[] {
  const parts = allocate(a.tracks)
  return parts.map((p, i) => ({
    id: parts.length > 1 ? `${a.id}#${i + 1}` : a.id, kind: 'album', album: a, title: a.title, artist: a.artist, year: a.year,
    vol: i + 1, vols: parts.length, length: p.length, sides: { a: layout(p.a), b: layout(p.b) }, catalog: catalogOf(a.id),
    missing: [...p.a, ...p.b].filter((t) => t.missing).length
  }))
}

export function tapeOfMix(m: Mixtape, find: (id: string) => Track | undefined): Tape {
  const list = (ids: string[]) => ids.map((id) => find(id) ?? ghost(id))
  const a = list(m.a), b = list(m.b)
  return {
    id: m.id, kind: 'mix', mix: m, title: m.title, artist: '', vol: 1, vols: 1, length: m.length, sides: { a: layout(a), b: layout(b) },
    catalog: `C-${m.length}`, missing: [...a, ...b].filter((t) => t.missing).length
  }
}
/** Hueco que deja una canción que ya no está en la biblioteca. */
const ghost = (id: string): Track => ({ id, title: '—', artist: '', album: '', albumArtist: '', duration: 0, no: 0, disc: 1, codec: '', sampleRate: 44100, channels: 2, missing: true })

/** ¿Cabe `t` al final de esta cara? Devuelve los segundos que sobran (negativo: no cabe). */
export const room = (length: number, tracks: Track[], t?: Track) => sideSeconds(length) - (tracks.length || t ? LEAD : 0) - tracks.reduce((s, x) => s + x.duration, 0) - (t?.duration ?? 0)

/** Bobina: radio del paquete de cinta que queda con `sec` segundos enrollados. Espesor típico según duración. */
export const HUB_R = 0.108
const SPEED = 0.476 // 4,76 cm/s en unidades del cuarto (dm)
export function packRadius(sec: number, length: number) {
  const thick = { 46: 18, 60: 18, 74: 14, 90: 12, 100: 11, 110: 10, 120: 9 }[length] ?? Math.min(18, 1080 / length)
  return Math.sqrt(HUB_R ** 2 + (Math.max(0, sec) * SPEED * thick * 1e-5) / Math.PI)
}

export type { Look, TapeState }
export const mmss = (s: number) => { s = Math.max(0, Math.round(s)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
