/** Fondos sintetizados: lluvia en el cristal, noche con grillos lejanos, o el aire del propio cuarto. */
type Kind = 'off' | 'rain' | 'night' | 'room'

export class Ambience {
  private out: GainNode
  private bed: { stop(): void; gain: GainNode } | null = null
  kind: Kind = 'off'
  private volume = 0.35
  constructor(private ctx: AudioContext, dest: AudioNode) { this.out = ctx.createGain(); this.out.gain.value = 0.35; this.out.connect(dest) }

  set(kind: Kind, volume: number) {
    this.volume = volume
    this.out.gain.setTargetAtTime(volume ** 1.6, this.ctx.currentTime, 0.1)
    if (kind === this.kind) return
    this.kind = kind
    const old = this.bed
    this.bed = null
    if (old) { old.gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.5); setTimeout(() => old.stop(), 2500) }
    if (kind === 'off') return
    const c = this.ctx, g = c.createGain(), src = c.createBufferSource()
    g.gain.value = 0
    g.gain.setTargetAtTime(1, c.currentTime, 0.8)
    src.buffer = this.make(kind); src.loop = true
    src.connect(g).connect(this.out)
    src.start()
    this.bed = { gain: g, stop: () => { src.stop(); g.disconnect() } }
  }

  private make(kind: Kind) {
    const c = this.ctx, sr = c.sampleRate, n = sr * 14, b = c.createBuffer(2, n, sr), R = Math.random
    for (let ch = 0; ch < 2; ch++) {
      const d = b.getChannelData(ch)
      let z = 0, y = 0, x = 0
      if (kind === 'rain') {
        for (let i = 0; i < n; i++) { const w = R() * 2 - 1; z += (w - z) * 0.18; y += (z - y) * 0.02; d[i] = (z - y) * 0.16 }
        // gotas sueltas contra el cristal
        for (let k = 0; k < 900; k++) { const s = Math.floor(R() * n), f = 900 + R() * 3200, a = R() ** 3 * 0.16, t = 0.002 + R() * 0.006; for (let i = 0; i < sr * 0.03; i++) d[(s + i) % n] += Math.sin((6.2832 * f * i) / sr) * Math.exp(-i / (t * sr)) * a }
      } else if (kind === 'night') {
        for (let i = 0; i < n; i++) { const w = R() * 2 - 1; z += (w - z) * 0.01; d[i] = z * 0.35 }
        for (const [f, per, a] of [[4350, 0.62, 0.010], [4720, 0.83, 0.007], [3980, 1.31, 0.006]]) for (let i = 0; i < n; i++) { const p = ((i / sr + ch * 0.05) % per) / per; if (p < 0.42) d[i] += Math.sin((6.2832 * f * i) / sr) * Math.max(0, Math.sin(p / 0.42 * Math.PI * 3)) ** 2 * a }
        for (let k = 0; k < 2; k++) { const s = Math.floor(R() * n * 0.6), l = sr * 5; for (let i = 0; i < l; i++) { const w = R() * 2 - 1; x += (w - x) * 0.04; d[(s + i) % n] += x * Math.sin((i / l) * Math.PI) ** 2 * 0.06 } }
      } else for (let i = 0; i < n; i++) { const w = R() * 2 - 1; z += (w - z) * 0.03; y += (z - y) * 0.03; d[i] = y * 0.5 + Math.sin((6.2832 * 100 * i) / sr) * 0.0015 }
      // cruce para que el bucle no se note
      const f = sr
      for (let i = 0; i < f; i++) { const t = i / f; d[i] = d[i] * t + d[n - f + i] * (1 - t) }
    }
    // acorta el final ya mezclado
    const o = c.createBuffer(2, n - sr, sr)
    for (let ch = 0; ch < 2; ch++) o.copyToChannel(b.getChannelData(ch).subarray(0, n - sr), ch)
    return o
  }
}
