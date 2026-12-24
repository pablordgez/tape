/** Orquesta carpetas, escaneo y discos; emite instantáneas completas al cuarto. */
import { app } from 'electron'
import { copyFileSync, existsSync, readFileSync, watch, type FSWatcher } from 'node:fs'
import { join, relative, isAbsolute, resolve } from 'node:path'
import { Worker } from 'node:worker_threads'
import type { Album, LibrarySnapshot, ScanProgress } from '../shared/types'
import { groupAlbums } from './grouping'
import type { Pictures } from './pictures'
import type { ScanMessage } from './scanner'
import type { Store } from './store'

export const inside = (file: string, folder: string) => {
  const r = relative(folder, file)
  return !!r && !r.startsWith('..') && !isAbsolute(r)
}

export class Library {
  private worker: Worker | null = null
  private running: Promise<void> | null = null
  private watchers = new Map<string, FSWatcher>()
  private timer: NodeJS.Timeout | null = null
  private again = false

  private welcome: Album | null = null

  constructor(private store: Store, private pics: Pictures, private demoDir: string, private onProgress: (p: ScanProgress) => void, private onChange: (s: LibrarySnapshot) => void) {
    try {
      const songs = JSON.parse(readFileSync(join(demoDir, 'demo.json'), 'utf8')) as { title: string; duration: number }[], title = app.getLocale().startsWith('es') ? 'Primera cinta' : 'First Tape'
      if (!pics.has('welcome')) copyFileSync(join(demoDir, 'cover.jpg'), join(pics.dir, 'welcome'))
      this.welcome = {
        id: 'welcome', title, artist: 'Tape', year: 1989, art: 'tape://art/welcome', palette: ['#c4522f', '#ffd08a', '#16283f', '#7a3f58', '#f08a4b'], addedAt: 0,
        tracks: songs.map((s, i) => ({ id: `welcome-${i + 1}`, title: s.title, artist: 'Tape', album: title, albumArtist: 'Tape', duration: s.duration, no: i + 1, disc: 1, codec: 'Opus', sampleRate: 48000, channels: 2 }))
      }
    } catch { /* sin cinta de bienvenida */ }
  }

  /** Ruta de una canción, venga de la biblioteca o de la cinta de bienvenida. */
  pathOf(id: string) { const m = /^welcome-(\d)$/.exec(id); return m ? join(this.demoDir, `${m[1]}.opus`) : this.store.pathOf(id) }

  albums(): Album[] {
    const es = app.getLocale().startsWith('es')
    const g = groupAlbums(this.store.rows(), es ? 'Varios artistas' : 'Various artists', es ? 'Desconocido' : 'Unknown')
    const over = this.store.artOverrides()
    const mine = g.map((a): Album => {
      const h = over.get(a.id) ?? g.artOf!.get(a.id)
      return h ? { ...a, art: `tape://art/${h}`, palette: this.store.palette(h) ?? undefined } : a
    })
    return this.welcome && this.store.settings().welcome ? [this.welcome, ...mine] : mine
  }

  snapshot(): LibrarySnapshot {
    const rows = this.store.rows()
    return {
      albums: this.albums(), mixtapes: this.store.mixtapes(), tapes: this.store.tapes(), settings: this.store.settings(),
      folders: this.store.folders().map((path) => ({ path, tracks: rows.filter((r) => inside(r.path, path)).length, missing: !existsSync(path) || undefined }))
    }
  }

  async add(paths: string[]) {
    const have = this.store.folders()
    for (const p of paths.map((x) => resolve(x))) if (!have.some((h) => h === p || inside(p, h))) this.store.addFolder(p)
    await this.scan()
  }
  remove(p: string) {
    this.store.removeFolder(p, inside)
    this.watch()
  }
  cancel() { this.worker?.postMessage('cancel') }

  /** Un solo escaneo a la vez; si llegan cambios durante uno, se repite al acabar. */
  scan(): Promise<void> {
    if (this.running) { this.again = true; return this.running }
    this.running = this.run().finally(() => {
      this.running = null
      if (this.again) { this.again = false; void this.scan() }
    })
    return this.running
  }

  private run() {
    return new Promise<void>((done) => {
      const w = (this.worker = new Worker(join(import.meta.dirname, 'scanner.js'), {
        workerData: { folders: this.store.folders(), known: this.store.known(), artDir: this.pics.dir }
      }))
      let changed = false, lastPush = Date.now()
      const finish = () => { this.worker = null; void w.terminate(); this.watch(); done() }
      w.on('error', (e) => { console.error('escaneo', e); this.onProgress({ phase: 'done', done: 0, total: 0, added: 0 }); finish() })
      // en cadena: cada lote termina de guardarse antes del siguiente
      let chain = Promise.resolve()
      let added = 0
      w.on('message', (m: ScanMessage) => {
        if (m.type === 'progress') return this.onProgress({ phase: m.phase, done: m.done, total: m.total, added: m.added, current: m.current })
        chain = chain.then(async () => {
          if (m.type === 'rows') {
            this.store.ingest(m.rows, existsSync)
            added += m.rows.length
            changed = true
            for (const h of new Set(m.rows.map((r) => r.art))) if (h && !this.store.palette(h)) this.store.setPalette(h, await this.pics.palette(h))
            // las cintas van llegando a la estantería mientras se lee
            if (Date.now() - lastPush > 900) { lastPush = Date.now(); this.onChange(this.snapshot()) }
          } else {
            if (!m.cancelled) {
              // una carpeta desconectada marca sus cintas como ausentes, no las borra
              this.store.reconcile(m.seen)
              changed = true
            }
            this.onProgress({ phase: m.cancelled ? 'cancelled' : 'done', done: m.seen.length, total: m.seen.length, added })
            if (changed) this.onChange(this.snapshot())
            finish()
          }
        }).catch((e) => { console.error('biblioteca', e); finish() })
      })
    })
  }

  watch() {
    const want = new Set(this.store.folders())
    for (const [p, w] of this.watchers) if (!want.has(p)) { w.close(); this.watchers.delete(p) }
    for (const p of want) {
      if (this.watchers.has(p) || !existsSync(p)) continue
      try {
        const w = watch(p, { recursive: true }, () => {
          if (this.timer) clearTimeout(this.timer)
          this.timer = setTimeout(() => void this.scan(), 2500)
        })
        w.on('error', () => { w.close(); this.watchers.delete(p) })
        this.watchers.set(p, w)
      } catch { /* sistema sin vigilancia recursiva: queda el reescaneo manual */ }
    }
  }

  close() { this.cancel(); for (const w of this.watchers.values()) w.close() }
}
