/** Mantiene decodificada una ventana de cinta alrededor del cabezal. Vive aparte para que ni la imagen ni el escaneo corten la música. */
import { openReader, type Block, type Reader } from './formats'
import { CHUNK, keyOf, type FeedReply, type FeedRequest, type PcmChunk, type Seg } from './protocol'

let port: MessagePort
let gen = -1
let segs: Seg[] = []
const readers = new Map<string, Promise<Reader>>()
const failed = new Set<number>()
const sent = new Set<number>()
let want = { pos: 0, dir: 1, speed: 1 }
let running = false

interface Cursor { seg: number; it: AsyncGenerator<Block, void, unknown>; next: number; left: Block | null }
let cur: Cursor | null = null

const reader = (s: Seg) => {
  let r = readers.get(s.track)
  if (!r) {
    r = openReader(s.url)
    readers.set(s.track, r)
    r.catch(() => {})
    // no guardar abiertos más que los pocos que rodean al cabezal
    if (readers.size > 5) { const [k, old] = readers.entries().next().value!; if (k !== s.track) { readers.delete(k); void old.then((x) => x.close()).catch(() => {}) } }
  }
  return r
}

/** Trozos deseados por orden de urgencia. */
function wishes(): [number, number][] {
  const out: [number, number][] = []
  const ahead = 12 + Math.min(40, Math.abs(want.speed) * 2.5), behind = 3
  const from = want.dir > 0 ? want.pos : want.pos - ahead, to = want.dir > 0 ? want.pos + ahead : want.pos + 1
  segs.forEach((s, i) => {
    if (failed.has(i) || s.end < from - behind || s.start > to) return
    const a = Math.max(0, Math.floor((from - s.start) / CHUNK)), b = Math.min(Math.ceil((s.end - s.start) / CHUNK) - 1, Math.floor((to - s.start) / CHUNK))
    for (let k = a; k <= b; k++) out.push([i, k])
  })
  const at = ([i, k]: [number, number]) => segs[i].start + k * CHUNK
  out.sort((x, y) => (want.dir > 0 ? at(x) - at(y) : at(y) - at(x)))
  return out
}

function sweep() {
  const keys: number[] = [], reach = 60 + Math.abs(want.speed) * 4
  for (const k of sent) {
    const t = segs[Math.floor(k / 100000)].start + (k % 100000) * CHUNK
    if (t < want.pos - (want.dir > 0 ? 10 : reach) || t > want.pos + (want.dir > 0 ? reach : 10)) { sent.delete(k); keys.push(k) }
  }
  if (keys.length) post({ t: 'drop', gen, keys })
}
const post = (m: FeedReply, tr: Transferable[] = []) => port.postMessage(m, tr)

async function make(g: number, seg: number, idx: number): Promise<PcmChunk | null> {
  const s = segs[seg], r = await reader(s)
  if (g !== gen) return null
  const rate = r.rate, n = Math.round(CHUNK * rate), start = idx * n
  const l = new Float32Array(n), rr = new Float32Array(n)
  if (!cur || cur.seg !== seg || cur.next !== idx) {
    void cur?.it.return()
    cur = { seg, it: r.from(start / rate - (idx ? 0.06 : 0)), next: idx, left: null }
  }
  const c = cur
  for (;;) {
    const b: Block | null = c.left ?? ((await c.it.next()).value as Block | undefined) ?? null
    if (g !== gen) return null
    c.left = null
    if (!b) break
    const o = Math.round(b.time * rate) - start, len = b.data[0].length
    const L = b.data[0], R = b.data[1] ?? L
    const i0 = Math.max(0, -o), i1 = Math.min(len, n - o)
    if (i1 > i0) { l.set(L.subarray(i0, i1), o + i0); rr.set(R.subarray(i0, i1), o + i0) }
    if (o + len >= n) { if (o + len > n) c.left = b; break }
  }
  c.next = idx + 1
  return { seg, idx, rate, l, r: rr }
}

async function pump() {
  if (running) return
  running = true
  try {
    for (;;) {
      const g = gen
      sweep()
      const next = wishes().find(([s, i]) => !sent.has(keyOf(s, i)))
      if (!next) break
      const [seg, idx] = next
      try {
        const c = await make(g, seg, idx)
        if (g !== gen) { cur = null; continue }
        if (c) { sent.add(keyOf(seg, idx)); post({ t: 'pcm', gen: g, c }, [c.l.buffer, c.r.buffer]) }
      } catch (e) {
        cur = null
        if (g !== gen) continue
        failed.add(seg)
        readers.delete(segs[seg].track)
        self.postMessage({ gen: g, seg, message: e instanceof Error ? e.message : String(e) })
      }
    }
  } finally { running = false }
}

self.onmessage = (e: MessageEvent) => {
  port = e.data.port as MessagePort
  port.onmessage = ({ data: m }: MessageEvent<FeedRequest>) => {
    if (m.t === 'load') { gen = m.gen; segs = m.segs; sent.clear(); failed.clear(); void cur?.it.return(); cur = null }
    else if (m.t === 'unload') { gen = -1; segs = []; sent.clear(); void cur?.it.return(); cur = null; for (const r of readers.values()) void r.then((x) => x.close()).catch(() => {}); readers.clear() }
    else if (m.gen === gen) { want = { pos: m.pos, dir: m.dir, speed: m.speed }; void pump() }
  }
}
