/** Hilo de escaneo: recorre carpetas y lee etiquetas sin tocar jamás un archivo de música. */
import { parentPort, workerData } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { open, readdir, readFile, stat, writeFile, access } from 'node:fs/promises'
import { basename, dirname, extname, join } from 'node:path'
import { parseFile, selectCover } from 'music-metadata'

export interface FileRow {
  path: string; size: number; mtime: number; sig: string; art: string | null
  title: string; artist: string; album: string; albumArtist: string; year: number | null; genre: string | null
  no: number; disc: number; duration: number; codec: string; rate: number; bits: number | null; channels: number; comp: number
}
export type ScanMessage =
  | { type: 'progress'; phase: 'walk' | 'read'; done: number; total: number; added: number; current?: string }
  | { type: 'rows'; rows: FileRow[] }
  | { type: 'done'; seen: string[]; cancelled: boolean }

export const AUDIO = new Set(['.mp3', '.m4a', '.m4b', '.aac', '.ogg', '.oga', '.opus', '.flac', '.wav', '.aif', '.aiff', '.aifc'])
const COVERS = /^(cover|folder|front|album|portada|caratula|carátula)\.(jpe?g|png|webp)$/i

const { folders, known, artDir } = workerData as { folders: string[]; known: Record<string, [number, number]>; artDir: string }
const port = parentPort!
let cancelled = false
port.on('message', (m) => { if (m === 'cancel') cancelled = true })
const say = (m: ScanMessage) => port.postMessage(m)

async function walk(dir: string, out: string[]) {
  if (cancelled) return
  const items = await readdir(dir, { withFileTypes: true })
  for (const it of items) {
    if (it.name.startsWith('.') || it.name === '$RECYCLE.BIN' || it.name === 'System Volume Information') continue
    const p = join(dir, it.name)
    if (it.isDirectory()) { try { await walk(p, out) } catch { /* carpeta sin permiso: seguimos */ } }
    else if (it.isFile() && AUDIO.has(extname(it.name).toLowerCase())) {
      out.push(p)
      if (out.length % 200 === 0) say({ type: 'progress', phase: 'walk', done: 0, total: out.length, added: 0, current: dir })
    }
  }
}

/** Huella barata: tamaño y 48 KB del centro. Reconoce un archivo movido o renombrado. */
async function signature(path: string, size: number) {
  const f = await open(path, 'r')
  try {
    const b = Buffer.alloc(Math.min(49152, size))
    await f.read(b, 0, b.length, Math.max(0, Math.floor(size / 2) - b.length / 2))
    return createHash('sha1').update(String(size)).update(b).digest('base64url').slice(0, 22)
  } finally { await f.close() }
}

const saved = new Set<string>()
async function keepArt(data: Uint8Array) {
  const h = createHash('sha1').update(data).digest('hex').slice(0, 24)
  if (!saved.has(h)) {
    saved.add(h)
    const p = join(artDir, h)
    try { await access(p) } catch { await writeFile(p, data) }
  }
  return h
}

const folderArt = new Map<string, Promise<string | null>>()
function artOfFolder(dir: string) {
  let p = folderArt.get(dir)
  if (!p) {
    p = (async () => {
      try {
        const f = (await readdir(dir)).filter((n) => COVERS.test(n)).sort()[0]
        return f ? await keepArt(await readFile(join(dir, f))) : null
      } catch { return null }
    })()
    folderArt.set(dir, p)
  }
  return p
}

const clean = (s?: string | null) => (s ?? '').replace(/\0/g, '').trim()

async function read(path: string, size: number, mtime: number): Promise<FileRow | null> {
  const name = basename(path, extname(path))
  const guess = /^(?:(\d{1,2})[-. ])?(\d{1,3})[-._ ]+(.+)$/.exec(name)
  try {
    const m = await parseFile(path, { duration: true })
    const c = m.common, f = m.format
    if (!f.duration || f.duration < 0.3) return null
    const pic = selectCover(c.picture)
    return {
      path, size, mtime, sig: await signature(path, size),
      art: pic && pic.data.length > 200 ? await keepArt(pic.data) : await artOfFolder(dirname(path)),
      title: clean(c.title) || (guess ? guess[3].replaceAll('_', ' ') : name),
      artist: clean(c.artist), album: clean(c.album), albumArtist: clean(c.albumArtist),
      year: c.year ?? null, genre: clean(c.genres?.[0]) || null,
      no: c.trackNumber ?? (guess ? Number(guess[2]) : 0), disc: c.discNumber ?? (guess?.[1] ? Number(guess[1]) : 1),
      duration: f.duration, codec: clean(f.codec) || extname(path).slice(1).toUpperCase(), rate: f.sampleRate ?? 44100,
      bits: f.bitsPerSample ?? null, channels: f.numberOfChannels ?? 2, comp: c.compilation ? 1 : 0
    }
  } catch { return null }
}

async function run() {
  const files: string[] = []
  for (const f of folders) {
    try { await stat(f); await walk(f, files) } catch { /* carpeta desconectada */ }
  }
  const seen = [...new Set(files)]
  let done = 0, added = 0, last = 0
  let batch: FileRow[] = []
  const flush = () => { if (batch.length) { say({ type: 'rows', rows: batch }); batch = [] } }
  let i = 0
  const work = async () => {
    while (i < seen.length && !cancelled) {
      const path = seen[i++]
      try {
        const s = await stat(path)
        const k = known[path]
        if (!k || k[0] !== s.size || Math.abs(k[1] - s.mtimeMs) > 2) {
          const row = await read(path, s.size, s.mtimeMs)
          if (row) { batch.push(row); added++; if (batch.length >= 60) flush() }
        }
      } catch { /* desapareció mientras leíamos */ }
      done++
      const now = Date.now()
      if (now - last > 80) { last = now; say({ type: 'progress', phase: 'read', done, total: seen.length, added, current: path }) }
    }
  }
  await Promise.all(Array.from({ length: 6 }, work))
  flush()
  say({ type: 'done', seen, cancelled })
  // cerrar solos dejaría a medias los mensajes: el principal nos termina
}
void run()
