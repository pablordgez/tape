/** Cadena de audio: cabezal → tonos → vúmetros → balance → volumen. Lo mecánico y el ambiente van por su lado. */
import headUrl from './head.worklet.ts?worker&url'
import { Emitter } from '../core/bus'
import { Ambience } from './ambience'
import { Foley } from './foley'
import type { HeadCommand, HeadEvent, Seg } from './protocol'

export class Engine extends Emitter<{ end: ['start' | 'end']; arrived: []; bad: [number, string] }> {
  readonly ctx = new AudioContext({ latencyHint: 'playback' })
  readonly foley: Foley
  readonly ambience: Ambience
  private head!: AudioWorkletNode
  private bass: BiquadFilterNode
  private treble: BiquadFilterNode
  private bal: [GainNode, GainNode]
  private vol: GainNode
  readonly left: AnalyserNode
  readonly right: AnalyserNode
  private gen = 0
  private segs: Seg[] = []
  /** Último latido del cabezal, y el instante en que llegó. */
  private tick = { pos: 0, speed: 0, l: 0, r: 0, pl: 0, pr: 0, starving: false, at: 0 }
  private lead: HTMLAudioElement

  constructor() {
    super()
    const c = this.ctx
    this.bass = c.createBiquadFilter(); this.bass.type = 'lowshelf'; this.bass.frequency.value = 110
    this.treble = c.createBiquadFilter(); this.treble.type = 'highshelf'; this.treble.frequency.value = 6500
    this.left = c.createAnalyser(); this.right = c.createAnalyser()
    for (const a of [this.left, this.right]) { a.fftSize = 4096; a.smoothingTimeConstant = 0 }
    this.bal = [c.createGain(), c.createGain()]
    this.vol = c.createGain()
    this.vol.gain.value = 0
    const split = c.createChannelSplitter(2), merge = c.createChannelMerger(2)
    this.bass.connect(this.treble).connect(split)
    split.connect(this.left, 0); split.connect(this.right, 1)
    split.connect(this.bal[0], 0); split.connect(this.bal[1], 1)
    this.bal[0].connect(merge, 0, 0); this.bal[1].connect(merge, 0, 1)
    merge.connect(this.vol).connect(c.destination)
    this.foley = new Foley(c, c.destination)
    this.ambience = new Ambience(c, c.destination)
    this.lead = silence()
  }

  async start() {
    await Promise.all([this.ctx.audioWorklet.addModule(headUrl), this.foley.load().catch((e) => console.warn('ruidos', e))])
    this.head = new AudioWorkletNode(this.ctx, 'tape-head', { numberOfInputs: 0, outputChannelCount: [2] })
    this.head.connect(this.bass)
    this.head.port.onmessage = ({ data }: MessageEvent<HeadEvent>) => {
      if (data.t === 'tick') Object.assign(this.tick, data, { at: performance.now() })
      else if (data.t === 'end') this.emit('end', data.which)
      else this.emit('arrived')
    }
    const w = new Worker(new URL('./decoder.worker.ts', import.meta.url), { type: 'module' })
    // el decodificador habla directamente con el cabezal: aquí solo llegan los errores
    const pipe = new MessageChannel()
    w.postMessage({ port: pipe.port1 }, [pipe.port1])
    this.send({ t: 'port', port: pipe.port2 }, [pipe.port2])
    w.onmessage = ({ data }) => { if (data.gen === this.gen) this.emit('bad', data.seg, data.message) }
    w.onerror = (e) => console.error('decodificador', e.message)
  }
  private send(m: HeadCommand, tr: Transferable[] = []) { this.head.port.postMessage(m, tr) }

  /** Coloca una cara bajo el cabezal. */
  load(segs: Seg[], length: number, pos: number) {
    this.segs = segs
    this.send({ t: 'load', gen: ++this.gen, segs, length, pos })
    Object.assign(this.tick, { pos, speed: 0, l: 0, r: 0, pl: 0, pr: 0, at: performance.now() })
  }
  unload() { this.gen++; this.segs = []; this.send({ t: 'unload' }); Object.assign(this.tick, { pos: 0, speed: 0, l: 0, r: 0 }) }

  play() { void this.ctx.resume(); this.send({ t: 'motor', speed: 1, tau: 0.075, audible: true }); this.presence(true) }
  /** La pausa suelta el rodillo: frena casi en seco. */
  pause() { this.send({ t: 'motor', speed: 0, tau: 0.022, audible: true }); this.presence(false) }
  stop() { this.send({ t: 'motor', speed: 0, tau: 0.05, audible: true }); this.presence(false) }
  spin(speed: number, audible = false) { void this.ctx.resume(); this.send({ t: 'motor', speed, tau: 0.22, audible }) }
  windTo(pos: number, time: number) { void this.ctx.resume(); this.send({ t: 'wind', to: pos, time }) }
  jump(pos: number) { this.send({ t: 'pos', pos }); this.tick.pos = pos; this.tick.at = performance.now() }

  setTape(on: boolean, type: 1 | 2 | 4, hiss: number, wow: number, sat: number) { this.send({ t: 'tape', on, type, hiss, wow, sat }) }
  setTone(bass: number, treble: number) { const t = this.ctx.currentTime; this.bass.gain.setTargetAtTime(bass * 9, t, 0.03); this.treble.gain.setTargetAtTime(treble * 9, t, 0.03) }
  setVolume(v: number) { this.vol.gain.setTargetAtTime(v <= 0.001 ? 0 : v ** 2.2, this.ctx.currentTime, 0.02) }
  setBalance(b: number) { const t = this.ctx.currentTime; this.bal[0].gain.setTargetAtTime(Math.min(1, 1 - b), t, 0.02); this.bal[1].gain.setTargetAtTime(Math.min(1, 1 + b), t, 0.02) }

  /** Posición extrapolada para que los carretes giren suaves entre latidos. */
  get pos() { const k = this.tick; return k.pos + k.speed * Math.min(0.08, (performance.now() - k.at) / 1000) }
  get speed() { return this.tick.speed }
  get level() { return this.tick }

  async outputs() {
    const d = await navigator.mediaDevices.enumerateDevices()
    return d.filter((x) => x.kind === 'audiooutput').map((x) => ({ id: x.deviceId, label: x.label }))
  }
  async setOutput(id: string) {
    const c = this.ctx as AudioContext & { setSinkId?(id: string): Promise<void> }
    try { await c.setSinkId?.(id === 'default' ? '' : id); return true } catch { await c.setSinkId?.('').catch(() => {}); return false }
  }

  /** Un audio mudo en bucle hace que el sistema muestre los controles multimedia. */
  private presence(on: boolean) { if (on) void this.lead.play().catch(() => {}); else this.lead.pause() }
}

function silence() {
  const n = 8000 * 6, b = new ArrayBuffer(44 + n), v = new DataView(b), s = (o: number, t: string) => [...t].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  s(0, 'RIFF'); v.setUint32(4, 36 + n, true); s(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); s(36, 'data'); v.setUint32(40, n, true)
  new Uint8Array(b, 44).fill(128)
  const a = new Audio(URL.createObjectURL(new Blob([b], { type: 'audio/wav' })))
  a.loop = true
  return a
}
