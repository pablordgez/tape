/** Decodificador Apple Lossless. Chromium no lo trae, y las bibliotecas de siempre están llenas de él. */

export interface AlacConfig { frameLength: number; bitDepth: number; pb: number; mb: number; kb: number; channels: number; maxRun: number; sampleRate: number }

export function parseCookie(d: DataView): AlacConfig {
  return {
    frameLength: d.getUint32(0), bitDepth: d.getUint8(5), pb: d.getUint8(6), mb: d.getUint8(7), kb: d.getUint8(8),
    channels: d.getUint8(9), maxRun: d.getUint16(10), sampleRate: d.getUint32(20)
  }
}

class Bits {
  pos = 0
  constructor(private b: Uint8Array) {}
  /** 32 bits alineados desde la posición actual, sin avanzar. */
  peek32() {
    const i = this.pos >> 3, s = this.pos & 7, b = this.b
    const hi = ((b[i] ?? 0) << 24) | ((b[i + 1] ?? 0) << 16) | ((b[i + 2] ?? 0) << 8) | (b[i + 3] ?? 0)
    return s ? (hi << s) | ((b[i + 4] ?? 0) >>> (8 - s)) : hi
  }
  read(n: number): number {
    if (n === 0) return 0
    if (n > 24) { const h = this.read(n - 16); return ((h << 16) | this.read(16)) >>> 0 }
    const v = this.peek32() >>> (32 - n)
    this.pos += n
    return v
  }
  signed(n: number) { const v = this.read(n) | 0; return n >= 32 ? v : (v << (32 - n)) >> (32 - n) }
}

const ones = (v: number) => Math.clz32(~v)

/** Residuos con código Golomb adaptativo. */
function residuals(b: Bits, out: Int32Array, n: number, c: AlacConfig, pbf: number, bits: number) {
  const pb = (c.pb * pbf) >> 2, wb = (1 << c.kb) - 1
  let mb = c.mb, zmode = 0, i = 0
  while (i < n) {
    let k = 31 - Math.clz32((mb >>> 9) + 3)
    if (k > c.kb) k = c.kb
    const m = (1 << k) - 1
    let v: number
    const pre = ones(b.peek32())
    if (pre >= 9) { b.pos += 9; v = b.read(bits) }
    else {
      b.pos += pre + 1
      v = pre * m
      if (k !== 1) {
        const x = b.peek32() >>> (32 - k)
        if (x >= 2) { v += x - 1; b.pos += k } else b.pos += k - 1
      }
    }
    const nd = v + zmode
    out[i++] = nd & 1 ? -((nd + 1) >>> 1) : nd >>> 1
    mb = v > 0xffff ? 0xffff : pb * nd + mb - ((pb * mb) >> 9)
    zmode = 0
    if ((mb << 2) < 512 && i < n) {
      zmode = 1
      const kz = Math.clz32(mb) - 24 + ((mb + 16) >> 6), mz = ((1 << kz) - 1) & wb
      const p = ones(b.peek32())
      let run: number
      if (p >= 9) { b.pos += 9; run = b.read(16) }
      else {
        b.pos += p + 1
        const x = kz ? b.peek32() >>> (32 - kz) : 0
        if (x < 2) { run = p * mz; b.pos += kz - 1 } else { run = p * mz + x - 1; b.pos += kz }
      }
      const end = Math.min(n, i + run)
      while (i < end) out[i++] = 0
      if (run >= 65535) zmode = 0
      mb = 0
    }
  }
}

/** Predictor lineal adaptativo; `src` y `dst` pueden ser el mismo búfer. */
function predict(src: Int32Array, dst: Int32Array, n: number, co: Int16Array | null, order: number, bits: number, shift: number) {
  const sx = 32 - bits, half = shift ? 1 << (shift - 1) : 0
  dst[0] = src[0]
  if (order === 0) { if (src !== dst) dst.set(src.subarray(0, n)); return }
  if (order === 31) { let p = dst[0]; for (let j = 1; j < n; j++) { p = ((src[j] + p) << sx) >> sx; dst[j] = p } return }
  for (let j = 1; j <= order && j < n; j++) dst[j] = ((src[j] + dst[j - 1]) << sx) >> sx
  for (let j = order + 1; j < n; j++) {
    const top = dst[j - order - 1]
    let sum = 0
    for (let k = 0; k < order; k++) sum = (sum + Math.imul(co![k], dst[j - 1 - k] - top)) | 0
    let e = src[j]
    const sg = Math.sign(e)
    dst[j] = ((e + top + ((sum + half) >> shift)) << sx) >> sx
    if (sg > 0) for (let k = order - 1; k >= 0; k--) {
      const d = top - dst[j - 1 - k], s = Math.sign(d)
      co![k] -= s
      e -= (order - k) * ((s * d) >> shift)
      if (e <= 0) break
    }
    else if (sg < 0) for (let k = order - 1; k >= 0; k--) {
      const d = top - dst[j - 1 - k], s = Math.sign(d)
      co![k] += s
      e -= (order - k) * ((-s * d) >> shift)
      if (e >= 0) break
    }
  }
}

export class AlacDecoder {
  private pred: Int32Array
  private mix: [Int32Array, Int32Array]
  private low: Uint32Array
  constructor(readonly c: AlacConfig) {
    this.pred = new Int32Array(c.frameLength)
    this.mix = [new Int32Array(c.frameLength), new Int32Array(c.frameLength)]
    this.low = new Uint32Array(c.frameLength * 2)
  }

  /** Decodifica un paquete a Float32 por canal. */
  decode(packet: Uint8Array): Float32Array[] {
    const b = new Bits(packet), c = this.c, out: Float32Array[] = []
    const scale = 1 / 2 ** (c.bitDepth - 1)
    while (out.length < c.channels) {
      const type = b.read(3)
      if (type === 7) break
      if (type === 6) { let n = b.read(4); if (n === 15) n += b.read(8) - 1; b.pos += n * 8; continue }
      if (type === 4) { b.pos += 4; const al = b.read(1); let n = b.read(8); if (n === 255) n += b.read(8); if (al) b.pos = (b.pos + 7) & ~7; b.pos += n * 8; continue }
      if (type !== 0 && type !== 1 && type !== 3) throw new Error('ALAC: elemento no admitido')
      const nch = type === 1 ? 2 : 1
      b.pos += 16
      const h = b.read(4), shifted = (h >> 1) & 3
      const n = h & 8 ? b.read(32) : c.frameLength
      if (n > c.frameLength) throw new Error('ALAC: cuadro dañado')
      let mixBits = 0, mixRes = 0, sh = 0
      if (!(h & 1)) {
        sh = shifted * 8
        const bits = c.bitDepth - sh + (nch - 1)
        mixBits = b.read(8); mixRes = b.signed(8)
        const p = Array.from({ length: nch }, () => {
          const a = b.read(8), d = b.read(8), co = new Int16Array(32), order = d & 31
          for (let i = 0; i < order; i++) co[i] = b.signed(16)
          return { mode: a >> 4, shift: a & 15, pbf: d >> 5, order, co }
        })
        if (sh) for (let i = 0; i < n * nch; i++) this.low[i] = b.read(sh)
        for (let ch = 0; ch < nch; ch++) {
          residuals(b, this.pred, n, c, p[ch].pbf, bits)
          if (p[ch].mode) predict(this.pred, this.pred, n, null, 31, bits, 0)
          predict(this.pred, this.mix[ch], n, p[ch].co, p[ch].order, bits, p[ch].shift)
        }
      } else for (let i = 0; i < n; i++) for (let ch = 0; ch < nch; ch++) this.mix[ch][i] = b.signed(c.bitDepth)
      const L = new Float32Array(n), R = nch === 2 ? new Float32Array(n) : null
      const [u, v] = this.mix
      for (let i = 0; i < n; i++) {
        let l = u[i], r = 0
        if (R) { r = v[i]; if (mixRes) { l = u[i] + v[i] - ((mixRes * v[i]) >> mixBits); r = l - v[i] } }
        if (sh) { l = l * 2 ** sh + this.low[i * nch]; if (R) r = r * 2 ** sh + this.low[i * nch + 1] }
        L[i] = l * scale
        if (R) R[i] = r * scale
      }
      out.push(L)
      if (R) out.push(R)
    }
    return out
  }
}
