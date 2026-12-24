/** Ruidos mecánicos por síntesis modal: cada golpe es un puñado de resonancias amortiguadas y un chasquido de ruido. */
import { rng } from '../core/random'

type Mode = [hz: number, decay: number, amp: number]
interface Hit { modes?: Mode[]; noise?: { hz: number; q: number; decay: number; amp: number; attack?: number }[]; at?: number; amp?: number }

const plastic = (f: number, a = 1): Mode[] => [[f, 0.016, a], [f * 1.71, 0.011, a * 0.7], [f * 2.63, 0.008, a * 0.5], [f * 3.9, 0.005, a * 0.32]]
const metal = (f: number, a = 1): Mode[] => [[f, 0.05, a], [f * 1.48, 0.04, a * 0.55], [f * 2.31, 0.03, a * 0.4], [f * 3.17, 0.02, a * 0.25]]
const thump = (f: number, a = 1, d = 0.05): Mode[] => [[f, d, a], [f * 1.6, d * 0.6, a * 0.4]]
const rattle = (r: () => number, n: number, span: number, f: number, a: number): Hit[] =>
  Array.from({ length: n }, (_, i) => ({ at: (i / n) * span + r() * 0.02, modes: plastic(f * (0.8 + r() * 0.6), a * (0.4 + r() * 0.8)) }))

const RECIPES: Record<string, (r: () => number) => { hits: Hit[]; len: number }> = {
  keyDown: () => ({ len: 0.22, hits: [{ modes: [...thump(148, 0.55), ...plastic(760, 0.4)], noise: [{ hz: 2600, q: 0.7, decay: 0.006, amp: 0.55 }] }, { at: 0.028, modes: metal(1900, 0.13) }] }),
  keyUp: () => ({ len: 0.16, hits: [{ modes: [...plastic(1150, 0.26), ...thump(210, 0.18, 0.03)], noise: [{ hz: 3600, q: 0.8, decay: 0.005, amp: 0.25 }] }] }),
  latch: () => ({ len: 0.2, hits: [{ modes: metal(2350, 0.18), noise: [{ hz: 5200, q: 1, decay: 0.004, amp: 0.4 }] }, { at: 0.012, modes: plastic(980, 0.3) }] }),
  solenoid: () => ({ len: 0.3, hits: [{ modes: [...thump(92, 0.9, 0.06), ...metal(1420, 0.12)], noise: [{ hz: 1500, q: 0.6, decay: 0.01, amp: 0.4 }] }, { at: 0.055, modes: plastic(620, 0.16) }] }),
  doorOpen: () => ({ len: 0.75, hits: [{ modes: metal(1750, 0.14), noise: [{ hz: 3000, q: 0.8, decay: 0.006, amp: 0.4 }] }, { at: 0.03, noise: [{ hz: 620, q: 1.4, decay: 0.16, amp: 0.10, attack: 0.08 }] }, { at: 0.44, modes: thump(180, 0.22, 0.04) }] }),
  doorClose: () => ({ len: 0.4, hits: [{ noise: [{ hz: 700, q: 1.2, decay: 0.07, amp: 0.07, attack: 0.05 }] }, { at: 0.12, modes: [...thump(125, 0.8, 0.06), ...plastic(690, 0.4)], noise: [{ hz: 2200, q: 0.6, decay: 0.008, amp: 0.5 }] }, { at: 0.148, modes: metal(2100, 0.16) }] }),
  caseOpen: (r) => ({ len: 0.4, hits: [{ modes: plastic(2100, 0.5), noise: [{ hz: 4200, q: 0.8, decay: 0.005, amp: 0.7 }] }, { at: 0.022, modes: plastic(1500, 0.3) }, { at: 0.05, noise: [{ hz: 1700, q: 2.5, decay: 0.09, amp: 0.07, attack: 0.05 }] }, { at: 0.21, modes: plastic(900 + r() * 200, 0.12) }] }),
  caseClose: () => ({ len: 0.3, hits: [{ modes: [...plastic(1250, 0.6), ...thump(330, 0.3, 0.025)], noise: [{ hz: 3600, q: 0.6, decay: 0.007, amp: 0.8 }] }, { at: 0.016, modes: plastic(2300, 0.3) }] }),
  tapeOut: (r) => ({ len: 0.4, hits: [{ modes: plastic(1300, 0.3), noise: [{ hz: 2400, q: 0.8, decay: 0.02, amp: 0.25 }] }, ...rattle(r, 5, 0.16, 1500, 0.12)] }),
  tapeIn: (r) => ({ len: 0.45, hits: [{ noise: [{ hz: 1300, q: 1.2, decay: 0.05, amp: 0.10, attack: 0.03 }] }, ...rattle(r, 3, 0.07, 1300, 0.12), { at: 0.11, modes: [...thump(170, 0.55, 0.045), ...plastic(800, 0.45)], noise: [{ hz: 2000, q: 0.6, decay: 0.009, amp: 0.4 }] }] }),
  handle: (r) => ({ len: 0.3, hits: rattle(r, 4, 0.13, 1700, 0.10) }),
  shelfOut: (r) => ({ len: 0.35, hits: [{ noise: [{ hz: 2100, q: 1.1, decay: 0.07, amp: 0.13, attack: 0.05 }] }, { at: 0.13, modes: plastic(1150 + r() * 300, 0.18) }] }),
  shelfIn: (r) => ({ len: 0.35, hits: [{ noise: [{ hz: 1800, q: 1.1, decay: 0.05, amp: 0.12, attack: 0.05 }] }, { at: 0.10, modes: [...plastic(870 + r() * 200, 0.4), ...thump(260, 0.3, 0.03)] }] }),
  tick: (r) => ({ len: 0.06, hits: [{ modes: plastic(2300 + r() * 900, 0.09), noise: [{ hz: 5200, q: 1, decay: 0.002, amp: 0.10 }] }] }),
  detent: (r) => ({ len: 0.08, hits: [{ modes: metal(3100 + r() * 300, 0.04), noise: [{ hz: 4200, q: 1, decay: 0.002, amp: 0.13 }] }] }),
  lever: () => ({ len: 0.12, hits: [{ modes: [...metal(2600, 0.09), ...plastic(1400, 0.2)], noise: [{ hz: 4600, q: 0.8, decay: 0.003, amp: 0.35 }] }] }),
  lamp: () => ({ len: 0.2, hits: [{ modes: metal(1900, 0.10), noise: [{ hz: 3300, q: 0.9, decay: 0.004, amp: 0.5 }] }, { at: 0.034, modes: plastic(1100, 0.3) }] }),
  channel: () => ({ len: 0.35, hits: [{ modes: [...thump(170, 0.7, 0.05), ...metal(820, 0.25)], noise: [{ hz: 1700, q: 0.6, decay: 0.012, amp: 0.6 }] }, { at: 0.05, modes: metal(1150, 0.12) }] }),
  tvOn: () => ({ len: 1.3, hits: [{ modes: [...plastic(700, 0.4), ...thump(60, 0.9, 0.12)], noise: [{ hz: 2000, q: 0.7, decay: 0.01, amp: 0.5 }] }, { at: 0.08, noise: [{ hz: 6500, q: 0.7, decay: 0.32, amp: 0.10, attack: 0.1 }], modes: [[9200, 0.5, 0.012]] }] }),
  tvOff: () => ({ len: 0.7, hits: [{ modes: plastic(700, 0.4), noise: [{ hz: 2000, q: 0.7, decay: 0.01, amp: 0.4 }] }, { at: 0.04, modes: [[4200, 0.10, 0.03], [120, 0.10, 0.4]], noise: [{ hz: 7000, q: 0.7, decay: 0.07, amp: 0.08 }] }] }),
  paper: () => ({ len: 0.45, hits: [{ noise: [{ hz: 3600, q: 0.7, decay: 0.09, amp: 0.13, attack: 0.09 }, { hz: 6500, q: 1, decay: 0.05, amp: 0.07, attack: 0.05 }] }] }),
  peel: () => ({ len: 0.4, hits: Array.from({ length: 14 }, (_, i) => ({ at: i * 0.013, noise: [{ hz: 2600 + i * 260, q: 1.4, decay: 0.008, amp: 0.10 + i * 0.006 }] })) }),
  stick: () => ({ len: 0.2, hits: [{ modes: thump(210, 0.4, 0.03), noise: [{ hz: 1500, q: 0.7, decay: 0.018, amp: 0.3 }] }] }),
  punch: () => ({ len: 0.25, hits: [{ modes: [...plastic(980, 0.5), ...thump(200, 0.4, 0.03)], noise: [{ hz: 2800, q: 0.7, decay: 0.006, amp: 0.5 }] }, { at: 0.07, modes: plastic(1500, 0.2) }] }),
  ratchet: (r) => ({ len: 0.05, hits: [{ modes: plastic(1900 + r() * 200, 0.10), noise: [{ hz: 3800, q: 1.2, decay: 0.002, amp: 0.16 }] }] }),
  cap: () => ({ len: 0.18, hits: [{ modes: [...plastic(1250, 0.4), ...thump(420, 0.3, 0.02)], noise: [{ hz: 2600, q: 0.8, decay: 0.012, amp: 0.4 }] }] }),
  counter: (r) => ({ len: 0.12, hits: [{ modes: plastic(1700, 0.2) }, ...rattle(r, 3, 0.05, 2300, 0.10)] })
}
export type FoleyName = keyof typeof RECIPES

function render(rate: number, r: () => number, hits: Hit[], len: number) {
  const n = Math.ceil(len * rate), out = new Float32Array(n), tune = 0.96 + r() * 0.08
  for (const h of hits) {
    const s = Math.floor((h.at ?? 0) * rate)
    for (const [f, d, a] of h.modes ?? []) {
      const w = (2 * Math.PI * f * tune * (0.99 + r() * 0.02)) / rate, k = Math.exp(-1 / (d * rate)), amp = a * (0.85 + r() * 0.3)
      let e = 1
      for (let i = s; i < n && e > 1e-4; i++) { out[i] += Math.sin(w * (i - s)) * e * amp * Math.min(1, (i - s) / 12); e *= k }
    }
    for (const z of h.noise ?? []) {
      // paso banda de un polo complejo
      const w = (2 * Math.PI * z.hz * tune) / rate, al = Math.sin(w) / (2 * z.q), a0 = 1 + al, b0 = al / a0, a1 = (-2 * Math.cos(w)) / a0, a2 = (1 - al) / a0
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0
      const at = (z.attack ?? 0) * rate, end = Math.min(n, s + at + z.decay * rate * 7)
      for (let i = s; i < end; i++) {
        const j = i - s, e = at && j < at ? j / at : Math.exp(-(j - at) / (z.decay * rate)), x = (r() * 2 - 1) * e * z.amp * 2.2
        const y = b0 * (x - x2) - a1 * y1 - a2 * y2
        x2 = x1; x1 = x; y2 = y1; y1 = y
        out[i] += y
      }
    }
  }
  // redondea los picos: varios golpes a la vez no deben saturar la salida
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i] * 0.85)
  const fade = Math.min(n, Math.floor(rate * 0.01))
  for (let i = 0; i < fade; i++) out[n - 1 - i] *= i / fade
  return out
}

export class Foley {
  readonly out: GainNode
  private bank = new Map<string, AudioBuffer[]>()
  private dry: GainNode
  private motor: { gain: GainNode; band: BiquadFilterNode; hum: GainNode; osc: OscillatorNode } | null = null
  private squeak: { gain: GainNode; band: BiquadFilterNode } | null = null
  private last = new Map<string, number>()
  /** Posición horizontal en pantalla (-1..1) del último gesto. */
  pan = 0

  constructor(private ctx: AudioContext, dest: AudioNode) {
    this.out = ctx.createGain()
    this.out.connect(dest)
    this.dry = ctx.createGain()
    this.dry.connect(this.out)
    // un poco de cuarto: 0,25 s de cola corta y oscura
    const ir = ctx.createBuffer(2, ctx.sampleRate * 0.25, ctx.sampleRate), r = rng(4)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let z = 0; for (let i = 0; i < d.length; i++) { z += ((r() * 2 - 1) - z) * 0.35; d[i] = z * Math.exp(-i / (ctx.sampleRate * 0.045)) * 0.5 } }
    const room = ctx.createConvolver()
    room.buffer = ir
    const wet = ctx.createGain()
    wet.gain.value = 0.35
    this.dry.connect(room).connect(wet).connect(this.out)
    for (const [name, make] of Object.entries(RECIPES)) {
      this.bank.set(name, Array.from({ length: 4 }, (_, i) => {
        const q = rng(name + i), { hits, len } = make(q), pcm = render(ctx.sampleRate, q, hits, len)
        const b = ctx.createBuffer(1, pcm.length, ctx.sampleRate)
        b.copyToChannel(pcm, 0)
        return b
      }))
    }
  }

  play(name: FoleyName, gain = 1, rate = 1) {
    const now = this.ctx.currentTime
    if (now - (this.last.get(name) ?? -1) < 0.018) return
    this.last.set(name, now)
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain(), p = this.ctx.createStereoPanner()
    const v = this.bank.get(name)!
    s.buffer = v[Math.floor(Math.random() * v.length)]
    s.playbackRate.value = rate * (0.97 + Math.random() * 0.06)
    g.gain.value = gain * (0.85 + Math.random() * 0.25) * 0.8
    p.pan.value = Math.max(-0.7, Math.min(0.7, this.pan * 0.6))
    s.connect(g).connect(p).connect(this.dry)
    s.start()
  }

  private noise(sec = 2) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    const s = this.ctx.createBufferSource()
    s.buffer = b; s.loop = true; s.start()
    return s
  }

  /** Motor y carretes: `speed` en múltiplos de la velocidad normal. */
  setMotor(speed: number) {
    if (!this.motor) {
      if (!speed) return
      const c = this.ctx, band = c.createBiquadFilter(), gain = c.createGain(), hum = c.createGain(), osc = c.createOscillator()
      band.type = 'bandpass'; band.Q.value = 2.2; gain.gain.value = 0; hum.gain.value = 0
      osc.type = 'triangle'; osc.frequency.value = 58; osc.start()
      this.noise().connect(band).connect(gain).connect(this.dry)
      osc.connect(hum).connect(this.dry)
      this.motor = { gain, band, hum, osc }
    }
    const a = Math.abs(speed), m = this.motor, t = this.ctx.currentTime
    m.band.frequency.setTargetAtTime(a < 1.5 ? 420 : 650 + Math.min(40, a) * 42, t, 0.12)
    m.gain.gain.setTargetAtTime(a < 0.01 ? 0 : a < 1.5 ? 0.010 : 0.06 + Math.min(40, a) * 0.0016, t, 0.08)
    m.hum.gain.setTargetAtTime(a < 0.01 ? 0 : a < 1.5 ? 0.006 : 0.03, t, 0.08)
    m.osc.frequency.setTargetAtTime(a < 1.5 ? 58 : 70 + Math.min(40, a) * 2.4, t, 0.2)
  }

  /** Rotulador sobre papel: `v` es la velocidad del trazo 0..1. */
  setSqueak(v: number, hz = 2600) {
    if (!this.squeak) {
      if (!v) return
      const band = this.ctx.createBiquadFilter(), gain = this.ctx.createGain()
      band.type = 'bandpass'; band.Q.value = 3.5; gain.gain.value = 0
      this.noise().connect(band).connect(gain).connect(this.dry)
      this.squeak = { gain, band }
    }
    const t = this.ctx.currentTime
    this.squeak.gain.gain.setTargetAtTime(v * 0.10, t, 0.02)
    this.squeak.band.frequency.setTargetAtTime(hz * (0.75 + v * 0.7), t, 0.03)
  }
}
