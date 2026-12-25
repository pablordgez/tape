/** Fondos grabados: lluvia y gotas en el cristal, una noche con grillos, o el silencio de un cuarto. */
import { loop } from './foley'

type Kind = 'off' | 'rain' | 'night' | 'room'

export class Ambience {
  private out: GainNode
  private bed: { stop(): void; gain: GainNode } | null = null
  private made = new Map<Kind, Promise<AudioBuffer>>()
  kind: Kind = 'off'
  constructor(private ctx: AudioContext, dest: AudioNode) { this.out = ctx.createGain(); this.out.gain.value = 0.35; this.out.connect(dest) }

  set(kind: Kind, volume: number) {
    this.out.gain.setTargetAtTime(volume ** 1.6 * 2.6, this.ctx.currentTime, 0.1)
    if (kind === this.kind) return
    this.kind = kind
    const old = this.bed
    this.bed = null
    if (old) { old.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); setTimeout(() => old.stop(), 2500) }
    if (kind === 'off') return
    let b = this.made.get(kind)
    if (!b) this.made.set(kind, (b = loop(this.ctx, kind, 3)))
    void b.then((buffer) => {
      if (this.kind !== kind || this.bed) return
      const c = this.ctx, g = c.createGain(), src = c.createBufferSource()
      g.gain.value = 0
      g.gain.setTargetAtTime(1, c.currentTime, 0.8)
      src.buffer = buffer; src.loop = true
      src.connect(g).connect(this.out)
      src.start(0, Math.random() * buffer.duration)
      this.bed = { gain: g, stop: () => { src.stop(); g.disconnect() } }
    }).catch((e) => { this.made.delete(kind); console.warn('ambiente', e) })
  }
}
