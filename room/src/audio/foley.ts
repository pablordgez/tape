/** Ruidos mecánicos: grabaciones de pletinas, cajas, interruptores y papel de verdad. Se preparan en `workshop/sounds.mjs`. */
import { rng } from '../core/random'

export type FoleyName =
  | 'keyDown' | 'keyUp' | 'wmKey' | 'latch' | 'solenoid' | 'doorOpen' | 'doorClose' | 'caseOpen' | 'caseClose' | 'tapeOut' | 'tapeIn' | 'handle' | 'shelfOut' | 'shelfIn'
  | 'tick' | 'detent' | 'lever' | 'lamp' | 'channel' | 'tvOn' | 'tvOff' | 'paper' | 'peel' | 'stick' | 'punch' | 'ratchet' | 'cap'
export type Stroke = 'marker' | 'pen' | 'chalk'
type Take = [at: number, dur: number]

/** Trae un bucle y funde el final con el principio para que no se note la costura. */
export async function loop(ctx: BaseAudioContext, name: string, fade = 0.5) {
  const b = await ctx.decodeAudioData(await (await fetch(`snd/${name}.ogg`)).arrayBuffer()), f = Math.floor(Math.min(fade, b.duration / 4) * b.sampleRate), n = b.length - f
  const o = ctx.createBuffer(b.numberOfChannels, n, b.sampleRate)
  for (let c = 0; c < b.numberOfChannels; c++) {
    const x = b.getChannelData(c), y = o.getChannelData(c)
    y.set(x.subarray(0, n))
    for (let i = 0; i < f; i++) { const k = (i / f) * (Math.PI / 2); y[i] = x[i] * Math.sin(k) + x[n + i] * Math.cos(k) }
  }
  return o
}

export class Foley {
  readonly out: GainNode
  private dry: GainNode
  private strip: AudioBuffer | null = null
  private takes = new Map<string, Take[]>()
  private last = new Map<string, { at: number; n: number }>()
  private loops = new Map<string, { gain: GainNode; src: AudioBufferSourceNode }>()
  private buffers = new Map<string, AudioBuffer>()
  /** Posición horizontal en pantalla (-1..1) del último gesto. */
  pan = 0

  constructor(private ctx: AudioContext, dest: AudioNode) {
    this.out = ctx.createGain()
    this.out.connect(dest)
    this.dry = ctx.createGain()
    this.dry.connect(this.out)
    // las tomas son de cerca: una pizca de cola corta las sienta en el mismo cuarto
    const ir = ctx.createBuffer(2, ctx.sampleRate * 0.25, ctx.sampleRate), r = rng(4)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let z = 0; for (let i = 0; i < d.length; i++) { z += ((r() * 2 - 1) - z) * 0.3; d[i] = z * Math.min(1, i / (ctx.sampleRate * 0.004)) * Math.exp(-i / (ctx.sampleRate * 0.05)) * 0.5 } }
    const room = ctx.createConvolver(), wet = ctx.createGain()
    room.buffer = ir
    wet.gain.value = 0.22
    this.dry.connect(room).connect(wet).connect(this.out)
  }

  async load() {
    const [strip, map] = await Promise.all([fetch('snd/hits.ogg').then((r) => r.arrayBuffer()).then((b) => this.ctx.decodeAudioData(b)), fetch('snd/hits.json').then((r) => r.json() as Promise<Record<string, Take[]>>)])
    for (const [k, v] of Object.entries(map)) this.takes.set(k, v)
    this.strip = strip
    await Promise.all(['motor', 'wind', 'marker', 'pen', 'chalk'].map(async (n) => { this.buffers.set(n, await loop(this.ctx, n, n === 'wind' ? 0.08 : 0.3)) }))
  }

  play(name: FoleyName, gain = 1, rate = 1) {
    const now = this.ctx.currentTime, was = this.last.get(name), v = this.takes.get(name)
    if (!this.strip || !v || (was && now - was.at < 0.03)) return
    // nunca dos veces seguidas la misma toma
    let n = Math.floor(Math.random() * v.length)
    if (n === was?.n) n = (n + 1) % v.length
    this.last.set(name, { at: now, n })
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner()
    s.buffer = this.strip
    s.playbackRate.value = rate * (0.975 + Math.random() * 0.05)
    g.gain.value = gain * (0.88 + Math.random() * 0.2)
    p.pan.value = Math.max(-0.7, Math.min(0.7, this.pan * 0.6))
    s.connect(g).connect(p).connect(this.dry)
    s.start(0, v[n][0], v[n][1])
  }

  private loop(name: string) {
    let l = this.loops.get(name)
    const b = this.buffers.get(name)
    if (!l && b) {
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain()
      src.buffer = b; src.loop = true; gain.gain.value = 0
      src.connect(gain).connect(this.dry)
      src.start(0, Math.random() * b.duration)
      this.loops.set(name, (l = { gain, src }))
    }
    return l
  }

  /** Motor y carretes: `speed` en múltiplos de la velocidad normal. */
  setMotor(speed: number) {
    const a = Math.abs(speed), t = this.ctx.currentTime
    if (!a && !this.loops.size) return
    const m = this.loop('motor'), w = this.loop('wind'), fast = Math.min(1, Math.max(0, (a - 1.5) / 20))
    if (!m || !w) return
    m.gain.gain.setTargetAtTime(a < 0.01 ? 0 : 0.055, t, 0.08)
    m.src.playbackRate.setTargetAtTime(Math.max(0.5, Math.min(1.3, 0.55 + a * 0.45)), t, 0.15)
    w.gain.gain.setTargetAtTime(fast && 0.12 + fast * 0.3, t, 0.09)
    w.src.playbackRate.setTargetAtTime(0.6 + fast * 0.45, t, 0.2)
  }

  /** Lo que suena al dibujar: `v` es la velocidad del trazo 0..1. */
  setStroke(v: number, tool: Stroke = 'marker') {
    const t = this.ctx.currentTime
    for (const n of ['marker', 'pen', 'chalk'] as const) {
      if (n !== tool && !this.loops.has(n) || (!v && !this.loops.has(n))) continue
      const l = this.loop(n), on = n === tool ? v : 0
      l?.gain.gain.setTargetAtTime(on ** 0.7 * 0.9, t, on ? 0.02 : 0.045)
      if (on) l?.src.playbackRate.setTargetAtTime(0.85 + on * 0.35, t, 0.05)
    }
  }
}
