/** Lectores de audio con acceso aleatorio. Todos entregan bloques planos en Float32 con su marca de tiempo. */
import { ALL_FORMATS, AudioSampleSink, Input, UrlSource } from 'mediabunny'
import { AlacDecoder, parseCookie, type AlacConfig } from './alac'

export interface Block { time: number; rate: number; data: Float32Array[] }
export interface Reader {
  rate: number
  duration: number
  /** Bloques consecutivos a partir de `start` segundos. */
  from(start: number): AsyncGenerator<Block, void, unknown>
  close(): void
}

async function range(url: string, start: number, len: number) {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${start + len - 1}` } })
  if (r.status === 416) return { data: new Uint8Array(0), size: 0 }
  if (!r.ok) throw new Error(`No se pudo leer el archivo (${r.status})`)
  return { data: new Uint8Array(await r.arrayBuffer()), size: Number(r.headers.get('Content-Range')?.split('/')[1] ?? 0) }
}
const tag = (b: Uint8Array, i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3])
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength)

export async function openReader(url: string): Promise<Reader> {
  const head = await range(url, 0, 64)
  if (tag(head.data, 0) === 'FORM' && /^AIF[FC]$/.test(tag(head.data, 8))) return openAiff(url)
  const input = new Input({ source: new UrlSource(url, { maxCacheSize: 24 * 1024 * 1024 }), formats: ALL_FORMATS })
  const mp4 = tag(head.data, 4) === 'ftyp'
  try {
    const t = await input.getPrimaryAudioTrack()
    if (t && (await t.canDecode())) {
      const sink = new AudioSampleSink(t)
      return {
        rate: t.sampleRate, duration: await t.computeDuration(),
        async *from(start) {
          for await (const s of sink.samples(Math.max(0, start))) {
            const data: Float32Array[] = []
            for (let c = 0; c < Math.min(2, s.numberOfChannels); c++) {
              const f = new Float32Array(s.numberOfFrames)
              s.copyTo(f, { planeIndex: c, format: 'f32-planar' })
              data.push(f)
            }
            const b = { time: s.timestamp, rate: s.sampleRate, data }
            s.close()
            yield b
          }
        },
        close: () => input.dispose()
      }
    }
  } catch (e) { if (!mp4) { input.dispose(); throw e } }
  input.dispose()
  if (mp4) return openAlac(url)
  throw new Error('Formato de audio no reconocido')
}

async function openAiff(url: string): Promise<Reader> {
  const h = (await range(url, 0, 1 << 16)).data
  let i = 12, comm: { ch: number; frames: number; bits: number; rate: number; comp: string } | null = null, start = 0
  let block = h, base = 0
  for (;;) {
    if (i - base + 64 > block.length) { block = (await range(url, i, 4096)).data; base = i; if (block.length < 8) break }
    const o = i - base, id = tag(block, o), size = view(block).getUint32(o + 4)
    if (id === 'COMM') {
      const v = view(block), e = v.getUint16(o + 16) & 0x7fff, m = v.getUint32(o + 18) * 2 ** 32 + v.getUint32(o + 22)
      comm = { ch: v.getUint16(o + 8), frames: v.getUint32(o + 10), bits: v.getUint16(o + 14), rate: Math.round(m * 2 ** (e - 16383 - 63)), comp: size >= 22 ? tag(block, o + 26) : 'NONE' }
    }
    if (id === 'SSND') { start = i + 16 + view(block).getUint32(o + 8); if (comm) break }
    i += 8 + size + (size & 1)
  }
  if (!comm || !start) throw new Error('AIFF dañado')
  const { ch, frames, rate, comp } = comm, float = /^fl(32|64)$/i.test(comp), bytes = Math.ceil(comm.bits / 8)
  if (!float && !['NONE', 'sowt', 'twos'].includes(comp)) throw new Error(`AIFF comprimido (${comp}) no admitido`)
  const le = comp === 'sowt'
  const read = (v: DataView, p: number) => {
    if (float) return bytes === 8 ? v.getFloat64(p) : v.getFloat32(p)
    if (bytes === 1) return v.getInt8(p) / 128
    if (bytes === 2) return v.getInt16(p, le) / 32768
    if (bytes === 3) return (le ? (v.getInt8(p + 2) << 16) | v.getUint16(p, true) : (v.getInt8(p) << 16) | v.getUint16(p + 1)) / 8388608
    return v.getInt32(p, le) / 2147483648
  }
  return {
    rate, duration: frames / rate,
    async *from(t) {
      const N = 16384
      for (let f = Math.max(0, Math.floor(t * rate)); f < frames; f += N) {
        const n = Math.min(N, frames - f), { data } = await range(url, start + f * ch * bytes, n * ch * bytes), v = view(data)
        const got = Math.floor(data.length / (ch * bytes))
        yield { time: f / rate, rate, data: Array.from({ length: Math.min(2, ch) }, (_, c) => Float32Array.from({ length: got }, (_, k) => read(v, (k * ch + c) * bytes))) }
        if (got < n) return
      }
    },
    close() {}
  }
}

async function openAlac(url: string): Promise<Reader> {
  // busca moov aunque esté al final del archivo
  let at = 0, moov: Uint8Array | null = null
  const size = (await range(url, 0, 16)).size
  while (at < size) {
    const { data } = await range(url, at, 16), v = view(data)
    let len = v.getUint32(0)
    if (len === 1) len = Number(v.getBigUint64(8))
    if (len === 0) len = size - at
    if (tag(data, 4) === 'moov') { moov = (await range(url, at, len)).data; break }
    if (len < 8) break
    at += len
  }
  if (!moov) throw new Error('MP4 sin índice')
  const box = (b: Uint8Array, path: string[]): Uint8Array[] => {
    const out: Uint8Array[] = []
    for (let i = 0; i + 8 <= b.length;) {
      const n = view(b).getUint32(i)
      if (n < 8) break
      if (tag(b, i + 4) === path[0]) { const inner = b.subarray(i + 8, i + n); if (path.length === 1) out.push(inner); else out.push(...box(inner, path.slice(1))) }
      i += n
    }
    return out
  }
  for (const trak of box(moov.subarray(8), ['trak'])) {
    const stbl = box(trak, ['mdia', 'minf', 'stbl'])[0]
    if (!stbl) continue
    const stsd = box(stbl, ['stsd'])[0]
    if (!stsd || tag(stsd, 12) !== 'alac') continue
    const cookieBox = box(stsd.subarray(8 + 36), ['alac'])[0]
    if (!cookieBox) continue
    const cfg: AlacConfig = parseCookie(view(cookieBox.subarray(4)))
    const u32 = (n: string) => { const b = box(stbl, [n])[0]; return b ? view(b) : null }
    const stsz = u32('stsz')!, stsc = u32('stsc')!, stts = u32('stts')!, stco = u32('stco'), co64 = u32('co64')
    const count = stsz.getUint32(8), fixed = stsz.getUint32(4)
    const sizes = Array.from({ length: count }, (_, i) => fixed || stsz.getUint32(12 + i * 4))
    const chunks = stco ? stco.getUint32(4) : co64!.getUint32(4)
    const chunkAt = (i: number) => (stco ? stco.getUint32(8 + i * 4) : Number(co64!.getBigUint64(8 + i * 8)))
    const offs = new Array<number>(count)
    let s = 0
    const runs = stsc.getUint32(4)
    for (let r = 0; r < runs; r++) {
      const first = stsc.getUint32(8 + r * 12) - 1, per = stsc.getUint32(12 + r * 12), last = r + 1 < runs ? stsc.getUint32(20 + r * 12) - 1 : chunks
      for (let c = first; c < last && s < count; c++) { let o = chunkAt(c); for (let k = 0; k < per && s < count; k++) { offs[s] = o; o += sizes[s++] } }
    }
    let total = 0
    for (let i = 0; i < stts.getUint32(4); i++) total += stts.getUint32(8 + i * 8) * stts.getUint32(12 + i * 8)
    const rate = cfg.sampleRate
    return {
      rate, duration: total / rate,
      async *from(t) {
        const dec = new AlacDecoder(cfg)
        let i = Math.max(0, Math.floor((t * rate) / cfg.frameLength))
        while (i < count) {
          // agrupa paquetes contiguos en una sola lectura
          let j = i, len = 0
          while (j < count && j - i < 24 && offs[j] === offs[i] + len) len += sizes[j++]
          const { data } = await range(url, offs[i], len)
          let p = 0
          for (; i < j; i++) { const out = dec.decode(data.subarray(p, p + sizes[i])); p += sizes[i]; yield { time: (i * cfg.frameLength) / rate, rate, data: out.slice(0, 2) } }
        }
      },
      close() {}
    }
  }
  throw new Error('No hay audio que podamos leer en este archivo')
}
