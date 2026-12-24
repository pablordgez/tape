/** Lo que hay en el cuarto: discos convertidos en cintas, mixtapes, y lo que cada cinta recuerda. */
import type { Album, DesktopApi, LibrarySnapshot, Look, Mixtape, Settings, TapeLength, TapeState, Track } from '@shared/types'
import { DEFAULT_SETTINGS } from '@shared/types'
import { Signal } from '../core/bus'
import { hue, lum, sat } from '../tape/color'
import { defaultLook } from '../tape/look'
import { sideSeconds, tapeOfMix, tapesOfAlbum, type Side, type Tape } from '../tape/model'
import type { Mark } from '../shelf/shelf'

declare global { interface Window { tape: DesktopApi } }
export const api = () => window.tape

const plain = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
const byName = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
/** "The Clash" se busca en la C. */
const sortKey = (s: string) => s.replace(/^(the|el|la|los|las)\s+/i, '')

export type Filter = 'all' | 'albums' | 'mixes'

export class Library {
  readonly settings = new Signal<Settings>({ ...DEFAULT_SETTINGS })
  readonly query = new Signal('')
  readonly filter = new Signal<Filter>('all')
  /** Se dispara cuando cambia el conjunto o el orden de las cintas. */
  readonly changed = new Signal(0)
  folders: LibrarySnapshot['folders'] = []
  albums: Album[] = []
  mixtapes: Mixtape[] = []
  tapes: Tape[] = []
  private byId = new Map<string, Tape>()
  private tracks = new Map<string, Track>()
  private states: Record<string, TapeState> = {}
  private text = new Map<string, string>()
  private looks = new Map<string, Look>()
  private timers = new Map<string, number>()
  private sets: Partial<Settings> = {}

  async load() { this.take(await api().load()); return this }

  /** Aplica una instantánea y devuelve los ids de cintas que antes no estaban. */
  take(s: LibrarySnapshot): Set<string> {
    const had = new Set(this.byId.keys())
    this.folders = s.folders
    this.albums = s.albums
    this.mixtapes = s.mixtapes
    // lo que ya está en memoria manda sobre lo guardado: puede haber cambios aún sin escribir
    this.states = { ...s.tapes, ...Object.fromEntries(Object.entries(this.states).filter(([k]) => this.timers.has(k))) }
    if (!Object.keys(this.sets).length) this.settings.value = s.settings
    this.looks.clear()
    this.build()
    return new Set([...this.byId.keys()].filter((k) => !had.has(k)))
  }
  private build() {
    this.tracks = new Map(this.albums.flatMap((a) => a.tracks.map((t) => [t.id, t] as const)))
    this.tapes = [...this.albums.filter((a) => a.tracks.length).flatMap(tapesOfAlbum), ...this.mixtapes.map((m) => tapeOfMix(m, (id) => this.tracks.get(id)))]
    this.byId = new Map(this.tapes.map((t) => [t.id, t]))
    this.text = new Map(this.tapes.map((t) => [t.id, plain([t.title, t.artist, t.year ?? '', t.album?.genre ?? '', ...t.sides.a.concat(t.sides.b).map((c) => c.track.title + ' ' + (c.track.artist === t.artist ? '' : c.track.artist))].join(' '))]))
    this.changed.value++
  }
  get(id: string) { return this.byId.get(id) }
  track(id: string) { return this.tracks.get(id) }
  get allTracks() { return [...this.tracks.values()] }

  /** Lista visible según búsqueda, filtro y orden, con sus marcas de índice. */
  view(): { tapes: Tape[]; marks: Mark[] } {
    const q = plain(this.query.value.trim()).split(/\s+/).filter(Boolean), f = this.filter.value, s = this.settings.value.sort
    let list = this.tapes.filter((t) => (f === 'all' || (f === 'mixes') === (t.kind === 'mix')) && q.every((w) => this.text.get(t.id)!.includes(w)))
    const name = (t: Tape) => sortKey(t.kind === 'mix' ? t.title : s === 'title' ? t.title : t.artist)
    const mixFirst = (a: Tape, b: Tape) => (a.kind === b.kind ? 0 : a.kind === 'mix' ? -1 : 1)
    const cmp: Record<Settings['sort'], (a: Tape, b: Tape) => number> = {
      artist: (a, b) => byName.compare(name(a), name(b)) || (a.year ?? 0) - (b.year ?? 0) || byName.compare(a.title, b.title) || a.vol - b.vol,
      title: (a, b) => byName.compare(name(a), name(b)) || a.vol - b.vol,
      year: (a, b) => (a.year ?? 9999) - (b.year ?? 9999) || byName.compare(name(a), name(b)) || a.vol - b.vol,
      added: (a, b) => (b.album?.addedAt ?? b.mix!.createdAt) - (a.album?.addedAt ?? a.mix!.createdAt) || a.vol - b.vol,
      color: (a, b) => this.shade(a) - this.shade(b)
    }
    const score = (t: Tape) => (q.length && q.every((w) => plain(t.title + ' ' + t.artist).includes(w)) ? 0 : 1)
    list = list.sort((a, b) => (q.length ? score(a) - score(b) : 0) || mixFirst(a, b) || cmp[s](a, b))
    const marks: Mark[] = []
    if (!q.length) {
      let last = ''
      list.forEach((t, index) => {
        const l = t.kind === 'mix' ? 'MIX' : s === 'year' ? (t.year ? String(Math.floor(t.year / 5) * 5) : '?') : s === 'added' ? '' : s === 'color' ? this.lookOf(t).colors[0] : (plain(name(t))[0] ?? '#').toUpperCase().replace(/[^A-Z]/, '#')
        if (s === 'color' ? index % Math.max(1, Math.ceil(list.length / 22)) === 0 : l && l !== last) { marks.push({ label: l === '#' ? '0-9' : l, index }); last = l }
      })
    }
    return { tapes: list, marks }
  }
  private shade(t: Tape) { const c = this.lookOf(t).colors[0]; return sat(c) < 0.22 ? 1000 + lum(c) * 100 : Math.floor(hue(c) / 18) * 10 + lum(c) * 9 }

  // ——— aspecto ———
  /** Las cintas de un mismo disco comparten diseño. */
  lookKey(t: Tape) { return t.album?.id ?? t.id }
  lookOf(t: Tape): Look {
    const k = this.lookKey(t)
    let l = this.looks.get(k)
    if (!l) { const saved = this.states[k]?.look; l = saved ? { ...defaultLook(t), ...saved } : defaultLook(t); this.looks.set(k, l) }
    return l
  }
  customized(t: Tape) { return !!this.states[this.lookKey(t)]?.look }
  setLook(t: Tape, look: Look | null) {
    const k = this.lookKey(t)
    this.looks.delete(k)
    this.patch(k, { look: look ?? undefined })
  }

  // ——— memoria de cada cinta ———
  state(id: string): TapeState { return this.states[id] ?? {} }
  patch(id: string, p: Partial<TapeState>) {
    this.states[id] = { ...this.states[id], ...p }
    clearTimeout(this.timers.get(id))
    this.timers.set(id, window.setTimeout(() => { this.timers.delete(id); void api().saveTape(id, this.states[id]) }, 500))
  }
  flush() {
    for (const [id, t] of this.timers) { clearTimeout(t); void api().saveTape(id, this.states[id]) }
    this.timers.clear()
    if (Object.keys(this.sets).length) { void api().saveSettings(this.sets); this.sets = {} }
  }
  private setTimer = 0
  set(p: Partial<Settings>) {
    this.settings.value = { ...this.settings.value, ...p }
    Object.assign(this.sets, p)
    clearTimeout(this.setTimer)
    this.setTimer = window.setTimeout(() => { void api().saveSettings(this.sets); this.sets = {} }, 400)
  }

  // ——— mixtapes ———
  createMix(length: TapeLength, title: string): Tape {
    const now = Date.now(), m: Mixtape = { id: 'mix-' + crypto.randomUUID().slice(0, 12), title, length, a: [], b: [], createdAt: now, updatedAt: now }
    this.mixtapes.push(m)
    return this.commitMix(m, true)
  }
  /** Cambia una mixtape y devuelve su cinta reconstruida. */
  editMix(id: string, f: (m: Mixtape) => void): Tape | null {
    const m = this.mixtapes.find((x) => x.id === id)
    if (!m) return null
    f(m)
    m.updatedAt = Date.now()
    return this.commitMix(m, false)
  }
  private commitMix(m: Mixtape, fresh: boolean): Tape {
    const t = tapeOfMix(m, (id) => this.tracks.get(id))
    void api().saveMixtape(structuredClone(m))
    if (fresh) { this.tapes.push(t) } else this.tapes = this.tapes.map((x) => (x.id === t.id ? t : x))
    this.byId.set(t.id, t)
    this.text.set(t.id, plain([t.title, ...t.sides.a.concat(t.sides.b).map((c) => c.track.title + ' ' + c.track.artist)].join(' ')))
    this.changed.value++
    return t
  }
  deleteMix(id: string) {
    this.mixtapes = this.mixtapes.filter((m) => m.id !== id)
    delete this.states[id]
    void api().deleteMixtape(id)
    this.build()
  }

  /** Un disco cambió de carátula. */
  replaceAlbum(a: Album) { this.albums = this.albums.map((x) => (x.id === a.id ? a : x)); this.looks.delete(a.id); this.build() }

  searchTracks(q: string, limit = 60): Track[] {
    const w = plain(q.trim()).split(/\s+/).filter(Boolean), out: Track[] = []
    for (const t of this.tracks.values()) {
      if (t.missing) continue
      const s = plain(`${t.title} ${t.artist} ${t.album}`)
      if (w.every((x) => s.includes(x))) { out.push(t); if (out.length >= limit) break }
    }
    return out
  }
}

/** Posición inicial de una cinta según lo que recuerda: enrollado visto desde la cara A. */
export function woundOf(t: Tape, s: TapeState): { side: Side; wound: number } {
  const L = sideSeconds(t.length), w = s.wound
  if (!w) return { side: 'a', wound: 0 }
  return { side: w.side, wound: Math.min(L, Math.max(0, w.side === 'a' ? w.pos : L - w.pos)) }
}
