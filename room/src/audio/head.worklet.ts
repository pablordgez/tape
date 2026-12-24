/** El cabezal. Lee la cinta a la velocidad que lleve el motor: arranques, frenadas, rebobinado audible
 *  y lloro salen de mover de verdad la posición de lectura, no de efectos añadidos. */
import { CHUNK, keyOf, type FeedReply, type HeadCommand, type HeadEvent, type PcmChunk, type Seg } from './protocol'

declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor { readonly port: MessagePort; constructor() }
declare function registerProcessor(name: string, c: unknown): void

// interpolación sinc con ventana: 16 cruces por cero, 512 fases
const TAPS = 32, PHASES = 512
const SINC = (() => {
  const t = new Float32Array((PHASES + 1) * TAPS)
  for (let p = 0; p <= PHASES; p++) for (let k = 0; k < TAPS; k++) {
    const x = k - (TAPS / 2 - 1) - p / PHASES, w = 0.42 + 0.5 * Math.cos((Math.PI * x) / (TAPS / 2)) + 0.08 * Math.cos((2 * Math.PI * x) / (TAPS / 2))
    t[p * TAPS + k] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * (Math.abs(x) >= TAPS / 2 ? 0 : w)
  }
  return t
})()

class Biquad {
  private b0 = 1; private b1 = 0; private b2 = 0; private a1 = 0; private a2 = 0; private z1 = 0; private z2 = 0
  peak(f: number, q: number, db: number) { const A = 10 ** (db / 40), w = (2 * Math.PI * f) / sampleRate, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al / A; this.b0 = (1 + al * A) / a0; this.b1 = (-2 * c) / a0; this.b2 = (1 - al * A) / a0; this.a1 = (-2 * c) / a0; this.a2 = (1 - al / A) / a0; return this }
  low(f: number, q = 0.707) { const w = (2 * Math.PI * Math.min(f, sampleRate * 0.46)) / sampleRate, al = Math.sin(w) / (2 * q), c = Math.cos(w), a0 = 1 + al; this.b0 = (1 - c) / 2 / a0; this.b1 = (1 - c) / a0; this.b2 = this.b0; this.a1 = (-2 * c) / a0; this.a2 = (1 - al) / a0; return this }
  run(x: number) { const y = this.b0 * x + this.z1; this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y; return y }
}

class Head extends AudioWorkletProcessor {
  private feed: MessagePort | null = null
  private gen = -1
  private segs: Seg[] = []
  private chunks = new Map<number, PcmChunk>()
  private length = 0
  private pos = 0
  private speed = 0
  private goal = 0
  private tau = 0.08
  private audible = true
  private wind: { from: number; to: number; t: number; time: number } | null = null
  private atEnd = false
  private tape = { on: false, type: 2 as 1 | 2 | 4, hiss: 0.35, wow: 0.3, sat: 0.4 }
  private mix = 0
  private gate = 0
  private phase = [0, 1.3, 2.1]
  private drift = 0
  private noise = 0x2545f491
  private pink = [0, 0, 0, 0]
  private bump = [new Biquad().peak(78, 0.8, 2.4), new Biquad().peak(78, 0.8, 2.4)]
  private top = [new Biquad().low(15500), new Biquad().low(15500)]
  private drop = 1
  private dropGoal = 1
  private acc = { l: 0, r: 0, pl: 0, pr: 0, n: 0 }
  private lastWant = 0
  private starving = false
  private lastChunk: PcmChunk | null = null

  constructor() {
    super()
    this.port.onmessage = ({ data }: MessageEvent<HeadCommand>) => this.command(data)
  }

  private command(m: HeadCommand) {
    if (m.t === 'port') {
      this.feed = m.port
      m.port.onmessage = ({ data }: MessageEvent<FeedReply>) => {
        if (data.gen !== this.gen) return
        if (data.t === 'pcm') this.chunks.set(keyOf(data.c.seg, data.c.idx), data.c)
        else if (data.t === 'drop') for (const k of data.keys) this.chunks.delete(k)
      }
    } else if (m.t === 'load') {
      this.gen = m.gen; this.segs = m.segs; this.length = m.length; this.pos = m.pos; this.chunks.clear(); this.lastChunk = null
      this.speed = this.goal = 0; this.wind = null; this.atEnd = false
      this.feed?.postMessage({ t: 'load', gen: m.gen, segs: m.segs })
      this.ask(1)
    } else if (m.t === 'unload') { this.gen = -1; this.segs = []; this.chunks.clear(); this.lastChunk = null; this.speed = this.goal = 0; this.wind = null; this.feed?.postMessage({ t: 'unload' }) }
    else if (m.t === 'motor') { this.goal = m.speed; this.tau = m.tau; this.audible = m.audible; this.wind = null; if (m.speed) { this.atEnd = false; this.ask(Math.sign(m.speed)) } }
    else if (m.t === 'wind') { this.wind = { from: this.pos, to: m.to, t: 0, time: m.time }; this.goal = 0; this.atEnd = false }
    else if (m.t === 'pos') { this.pos = m.pos; this.wind = null; this.atEnd = false; this.ask(1) }
    else if (m.t === 'tape') {
      this.tape = m
      const f = { 1: 12800, 2: 15800, 4: 18500 }[m.type], b = { 1: 3, 2: 2.2, 4: 1.6 }[m.type]
      this.top = [new Biquad().low(f, 0.62), new Biquad().low(f, 0.62)]
      this.bump = [new Biquad().peak(78, 0.8, b), new Biquad().peak(78, 0.8, b)]
    }
  }
  private say(m: HeadEvent) { this.port.postMessage(m) }
  private ask(dir: number) {
    this.lastWant = currentTime
    if (this.gen >= 0) this.feed?.postMessage({ t: 'want', gen: this.gen, pos: this.wind ? this.wind.to : this.pos, dir: dir || 1, speed: this.goal || 1 })
  }
  private rand() { let x = this.noise; x ^= x << 13; x ^= x >>> 17; x ^= x << 5; this.noise = x; return x / 2147483648 }

  /** Segmento bajo el cabezal, con búsqueda perezosa: casi siempre es el mismo. */
  private si = 0
  private segAt(p: number) {
    const s = this.segs
    let i = this.si
    if (i >= s.length) i = 0
    if (!s.length) return -1
    while (i > 0 && p < s[i].start) i--
    while (i < s.length - 1 && p >= s[i + 1].start) i++
    this.si = i
    return p >= s[i].start && p < s[i].end ? i : -1
  }

  private out = [0, 0]
  private fetchSample(seg: number, i: number, n: number) {
    // i: índice absoluto dentro del segmento
    const idx = Math.floor(i / n)
    let c = this.lastChunk
    if (!c || c.seg !== seg || c.idx !== idx) { c = this.chunks.get(keyOf(seg, idx)) ?? null; if (c) this.lastChunk = c }
    if (!c) return false
    const k = i - idx * n
    this.out[0] = c.l[k]; this.out[1] = c.r[k]
    return true
  }

  private read(p: number, o: [number, number], fine: boolean) {
    o[0] = o[1] = 0
    const s = this.segAt(p)
    if (s < 0) return true
    const local = p - this.segs[s].start
    const first = this.chunks.get(keyOf(s, Math.floor(local / CHUNK)))
    if (!first) return false
    const rate = first.rate, n = first.l.length, x = local * rate, i = Math.floor(x + 1e-7), f = Math.max(0, x - i)
    if (fine && f > 1e-6) {
      const k0 = i - (TAPS / 2 - 1), ph = f * PHASES, p0 = Math.floor(ph), pf = ph - p0, a = p0 * TAPS, b = a + TAPS
      let l = 0, r = 0
      const j0 = i % n - (TAPS / 2 - 1)
      if (j0 >= 0 && j0 + TAPS <= n && first.idx === Math.floor(i / n)) {
        const L = first.l, R = first.r
        for (let k = 0; k < TAPS; k++) { const w = SINC[a + k] + (SINC[b + k] - SINC[a + k]) * pf; l += L[j0 + k] * w; r += R[j0 + k] * w }
      } else for (let k = 0; k < TAPS; k++) {
        if (k0 + k < 0 || !this.fetchSample(s, k0 + k, n)) continue
        const w = SINC[a + k] + (SINC[b + k] - SINC[a + k]) * pf
        l += this.out[0] * w; r += this.out[1] * w
      }
      o[0] = l; o[1] = r
    } else {
      if (!this.fetchSample(s, i, n)) return true
      const l = this.out[0], r = this.out[1]
      if (f > 1e-6 && this.fetchSample(s, i + 1, n)) { o[0] = l + (this.out[0] - l) * f; o[1] = r + (this.out[1] - r) * f } else { o[0] = l; o[1] = r }
    }
    return true
  }

  process(_i: Float32Array[][], outputs: Float32Array[][]) {
    const [L, R] = outputs[0], N = L.length, dt = 1 / sampleRate, t = this.tape, o: [number, number] = [0, 0]
    const k = 1 - Math.exp(-dt / this.tau)
    let missed = false
    for (let n = 0; n < N; n++) {
      this.mix += ((t.on ? 1 : 0) - this.mix) * 0.0004
      const m = this.mix
      if (this.wind) {
        const w = this.wind
        w.t += dt
        const u = Math.min(1, w.t / w.time), e = u * u * u * (u * (u * 6 - 15) + 10), prev = this.pos
        this.pos = w.from + (w.to - w.from) * e
        this.speed = (this.pos - prev) / dt
        this.gate += (0 - this.gate) * 0.004
        if (u >= 1) { this.wind = null; this.speed = 0; this.say({ t: 'arrived' }) }
        L[n] = R[n] = 0
        continue
      }
      this.speed += (this.goal - this.speed) * k
      if (Math.abs(this.speed - this.goal) < 1e-5) this.speed = this.goal
      let v = this.speed
      if (m > 0.001 && v !== 0) {
        // lloro (lento) y trémolo (rápido), con una deriva que nunca se repite
        const p = this.phase
        p[0] += 0.55 * dt * 6.2832; p[1] += 1.31 * dt * 6.2832; p[2] += 7.7 * dt * 6.2832
        this.drift += (this.rand() - this.drift) * 0.0002
        v *= 1 + m * t.wow * (0.0022 * Math.sin(p[0]) + 0.0012 * Math.sin(p[1] + 0.6 * Math.sin(p[0])) + 0.0007 * Math.sin(p[2]) + this.drift * 0.03)
      }
      const moving = Math.abs(this.speed) > 0.004
      if (moving) {
        this.pos += v * dt
        if (this.pos >= this.length || this.pos <= 0) {
          this.pos = this.pos <= 0 ? 0 : this.length
          const dir = this.goal || this.speed
          if (!this.atEnd && ((dir > 0 && this.pos > 0) || (dir < 0 && this.pos === 0))) { this.atEnd = true; this.say({ t: 'end', which: dir > 0 ? 'end' : 'start' }) }
          this.speed = 0; this.goal = 0
        }
      }
      const fast = Math.abs(this.speed) > 2.5
      const ok = moving && this.audible ? this.read(this.pos, o, !fast) : ((o[0] = o[1] = 0), true)
      if (!ok) missed = true
      const g = moving && this.audible && ok ? (fast ? 0.32 : Math.min(1, Math.abs(this.speed) * 1.6)) : 0
      this.gate += (g - this.gate) * 0.006
      if (this.gate > 0.9995) this.gate = 1
      let l = o[0] * this.gate, r = o[1] * this.gate
      if (m > 0.0005) {
        const drive = 1 + t.sat * ({ 1: 2.2, 2: 1.7, 4: 1.1 }[t.type])
        const sat = (x: number) => Math.tanh(x * drive + 0.02 * t.sat) / Math.tanh(drive) * 0.94
        let a = this.top[0].run(sat(this.bump[0].run(l))), b = this.top[1].run(sat(this.bump[1].run(r)))
        // pequeñas caídas de nivel del óxido
        if (this.rand() > 0.999985) this.dropGoal = 1 - 0.35 * Math.abs(this.rand()) * t.wow
        if (this.rand() > 0.9997) this.dropGoal = 1
        this.drop += (this.dropGoal - this.drop) * 0.002
        a *= this.drop; b *= this.drop
        const x = a * 0.97 + b * 0.03; b = b * 0.97 + a * 0.03; a = x
        if (moving && this.audible) {
          const w1 = this.rand(), w2 = this.rand(), pk = this.pink
          pk[0] = pk[0] * 0.92 + w1 * 0.08; pk[1] = pk[1] * 0.92 + w2 * 0.08
          const h = t.hiss * ({ 1: 0.011, 2: 0.0068, 4: 0.0048 }[t.type]) * Math.min(1, Math.abs(this.speed))
          a += (w1 * 0.62 - pk[0] * 1.4) * h; b += (w2 * 0.62 - pk[1] * 1.4) * h
        }
        l += (a - l) * m; r += (b - r) * m
      }
      L[n] = l; R[n] = r
      const c = this.acc
      c.l += l * l; c.r += r * r; c.pl = Math.max(c.pl, Math.abs(l)); c.pr = Math.max(c.pr, Math.abs(r))
    }
    // en modo limpio, encaja la posición en la rejilla de muestras: lectura exacta, sin interpolar
    if (this.speed === 1 && this.goal === 1 && this.mix < 0.001 && this.si < this.segs.length) {
      const s = this.segs[this.si], c = this.lastChunk
      if (s && c && c.seg === this.si && c.rate === sampleRate) { const x = (this.pos - s.start) * sampleRate, e = Math.round(x) - x; if (Math.abs(e) > 1e-7) this.pos += (Math.abs(e) < 0.002 ? e : Math.sign(e) * 0.002) / sampleRate }
    }
    this.starving = missed
    this.acc.n += N
    if (this.acc.n >= 1024) {
      const c = this.acc
      this.say({ t: 'tick', pos: this.pos, speed: this.speed, l: Math.sqrt(c.l / c.n), r: Math.sqrt(c.r / c.n), pl: c.pl, pr: c.pr, starving: this.starving })
      this.acc = { l: 0, r: 0, pl: 0, pr: 0, n: 0 }
    }
    if (currentTime - this.lastWant > 0.12 && (this.speed || missed)) this.ask(Math.sign(this.goal || this.speed || 1))
    return true
  }
}
registerProcessor('tape-head', Head)
