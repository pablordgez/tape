/** Base de datos local. Una fila por archivo de música; todo lo creado por la persona, en documentos JSON. */
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { dirname } from 'node:path'
import { DEFAULT_SETTINGS, type Mixtape, type Settings, type TapeState } from '../shared/types'
import type { FileRow } from './scanner'
import type { Row } from './grouping'

export class Store {
  private db: DatabaseSync
  constructor(path: string) {
    this.db = new DatabaseSync(path)
    this.db.exec(`
      PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS folders (path TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS files (
        id TEXT PRIMARY KEY, path TEXT UNIQUE, size INTEGER, mtime REAL, sig TEXT, art TEXT,
        title TEXT, artist TEXT, album TEXT, albumArtist TEXT, year INTEGER, genre TEXT, no INTEGER, disc INTEGER,
        duration REAL, codec TEXT, rate INTEGER, bits INTEGER, channels INTEGER, comp INTEGER, missing INTEGER DEFAULT 0, added INTEGER);
      CREATE INDEX IF NOT EXISTS files_sig ON files(sig);
      CREATE TABLE IF NOT EXISTS arts (hash TEXT PRIMARY KEY, palette TEXT);
      CREATE TABLE IF NOT EXISTS album_art (album TEXT PRIMARY KEY, hash TEXT, source TEXT);
      CREATE TABLE IF NOT EXISTS tapes (id TEXT PRIMARY KEY, doc TEXT);
      CREATE TABLE IF NOT EXISTS mixtapes (id TEXT PRIMARY KEY, doc TEXT);
      CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT);`)
  }
  private all<T>(sql: string, ...p: (string | number | null)[]) { return this.db.prepare(sql).all(...p) as unknown as T[] }
  private run(sql: string, ...p: (string | number | null)[]) { this.db.prepare(sql).run(...p) }
  private tx(f: () => void) { this.db.exec('BEGIN'); try { f(); this.db.exec('COMMIT') } catch (e) { this.db.exec('ROLLBACK'); throw e } }

  folders() { return this.all<{ path: string }>('SELECT path FROM folders ORDER BY path').map((r) => r.path) }
  addFolder(p: string) { this.run('INSERT OR IGNORE INTO folders VALUES (?)', p) }
  removeFolder(p: string, isInside: (file: string, folder: string) => boolean) {
    const rest = this.folders().filter((f) => f !== p)
    this.tx(() => {
      this.run('DELETE FROM folders WHERE path = ?', p)
      for (const r of this.all<{ id: string; path: string }>('SELECT id, path FROM files'))
        if (isInside(r.path, p) && !rest.some((f) => isInside(r.path, f))) this.run('DELETE FROM files WHERE id = ?', r.id)
    })
  }

  known() {
    const o: Record<string, [number, number]> = {}
    for (const r of this.all<{ path: string; size: number; mtime: number }>('SELECT path, size, mtime FROM files')) o[r.path] = [r.size, r.mtime]
    return o
  }

  /** Guarda lo leído. Un archivo con huella conocida cuya ruta ya no existe es el mismo, movido. */
  ingest(rows: FileRow[], exists: (p: string) => boolean) {
    this.tx(() => {
      const ins = this.db.prepare(`INSERT INTO files (id,path,size,mtime,sig,art,title,artist,album,albumArtist,year,genre,no,disc,duration,codec,rate,bits,channels,comp,missing,added)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,0,?)`)
      const upd = this.db.prepare(`UPDATE files SET path=?,size=?,mtime=?,sig=?,art=?,title=?,artist=?,album=?,albumArtist=?,year=?,genre=?,no=?,disc=?,duration=?,codec=?,rate=?,bits=?,channels=?,comp=?,missing=0 WHERE id=?`)
      for (const r of rows) {
        const vals = [r.path, r.size, r.mtime, r.sig, r.art, r.title, r.artist, r.album, r.albumArtist, r.year, r.genre, r.no, r.disc, r.duration, r.codec, r.rate, r.bits, r.channels, r.comp] as const
        const here = this.all<{ id: string }>('SELECT id FROM files WHERE path = ?', r.path)[0]
        const moved = here ?? this.all<{ id: string; path: string }>('SELECT id, path FROM files WHERE sig = ?', r.sig).find((x) => !exists(x.path))
        if (moved) upd.run(...vals, moved.id)
        else ins.run(randomUUID().slice(0, 13), ...vals, Date.now())
      }
    })
  }

  /** Marca lo que falta y olvida las ausencias de carpetas que ni siquiera se pudieron abrir. */
  reconcile(seen: string[]) {
    const s = new Set(seen)
    this.tx(() => {
      for (const r of this.all<{ id: string; path: string; missing: number }>('SELECT id, path, missing FROM files')) {
        const m = s.has(r.path) ? 0 : 1
        if (m !== r.missing) this.run('UPDATE files SET missing = ? WHERE id = ?', m, r.id)
      }
    })
  }

  rows() { return this.all<Row>('SELECT id,path,art,title,artist,album,albumArtist,year,genre,no,disc,duration,codec,rate,bits,channels,comp,missing,added FROM files') }
  pathOf(id: string) { return this.all<{ path: string }>('SELECT path FROM files WHERE id = ?', id)[0]?.path }
  dirsOf(id: string) { const p = this.pathOf(id); return p ? dirname(p) : undefined }

  palette(hash: string) { const r = this.all<{ palette: string }>('SELECT palette FROM arts WHERE hash = ?', hash)[0]; return r ? (JSON.parse(r.palette) as string[]) : null }
  setPalette(hash: string, p: string[]) { this.run('INSERT OR REPLACE INTO arts VALUES (?,?)', hash, JSON.stringify(p)) }
  artOverrides() { return new Map(this.all<{ album: string; hash: string }>('SELECT album, hash FROM album_art').map((r) => [r.album, r.hash])) }
  setArt(album: string, hash: string | null, source = '') {
    if (hash) this.run('INSERT OR REPLACE INTO album_art VALUES (?,?,?)', album, hash, source)
    else this.run('DELETE FROM album_art WHERE album = ?', album)
  }

  private docs<T>(t: 'tapes' | 'mixtapes') { return this.all<{ id: string; doc: string }>(`SELECT id, doc FROM ${t}`).map((r) => [r.id, JSON.parse(r.doc) as T] as const) }
  tapes() { return Object.fromEntries(this.docs<TapeState>('tapes')) }
  saveTape(id: string, s: TapeState) { this.run('INSERT OR REPLACE INTO tapes VALUES (?,?)', id, JSON.stringify(s)) }
  mixtapes() { return this.docs<Mixtape>('mixtapes').map((x) => x[1]).sort((a, b) => a.createdAt - b.createdAt) }
  saveMixtape(m: Mixtape) { this.run('INSERT OR REPLACE INTO mixtapes VALUES (?,?)', m.id, JSON.stringify(m)) }
  deleteMixtape(id: string) { this.run('DELETE FROM mixtapes WHERE id = ?', id); this.run('DELETE FROM tapes WHERE id = ?', id) }

  settings(): Settings {
    const s = { ...DEFAULT_SETTINGS } as Record<string, unknown>
    for (const r of this.all<{ k: string; v: string }>('SELECT k, v FROM kv')) if (r.k in s) s[r.k] = JSON.parse(r.v)
    return s as unknown as Settings
  }
  saveSettings(p: Partial<Settings>) {
    this.tx(() => { for (const [k, v] of Object.entries(p)) if (k in DEFAULT_SETTINGS) this.run('INSERT OR REPLACE INTO kv VALUES (?,?)', k, JSON.stringify(v)) })
  }
  close() { this.db.close() }
}
