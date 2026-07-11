export type FoleyKind = 'plastic' | 'latch' | 'button' | 'motor'

let audioContext: AudioContext | null = null

function context(): AudioContext {
  audioContext ??= new AudioContext()
  return audioContext
}

const PROFILES: Record<FoleyKind, { frequency: number; duration: number; gain: number; noise: number; filter: number }> = {
  plastic: { frequency: 176, duration: 0.09, gain: 0.045, noise: 0.24, filter: 1_800 },
  latch: { frequency: 920, duration: 0.045, gain: 0.034, noise: 0.36, filter: 3_800 },
  button: { frequency: 132, duration: 0.055, gain: 0.045, noise: 0.12, filter: 1_300 },
  motor: { frequency: 72, duration: 0.14, gain: 0.026, noise: 0.08, filter: 620 }
}

export function playFoley(kind: FoleyKind, volume = 0.65): void {
  if (volume <= 0) return
  const profile = PROFILES[kind]
  const ctx = context()
  if (ctx.state === 'suspended') void ctx.resume()
  const oscillator = ctx.createOscillator()
  const toneGain = ctx.createGain()
  const master = ctx.createGain()
  const filter = ctx.createBiquadFilter()
  const now = ctx.currentTime

  oscillator.type = kind === 'latch' ? 'square' : 'triangle'
  oscillator.frequency.setValueAtTime(profile.frequency, now)
  oscillator.frequency.exponentialRampToValueAtTime(Math.max(36, profile.frequency * 0.55), now + profile.duration)
  toneGain.gain.setValueAtTime(profile.gain, now)
  toneGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.duration)
  master.gain.setValueAtTime(volume, now)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(profile.filter, now)

  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * profile.duration))
  const noiseBuffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate)
  const samples = noiseBuffer.getChannelData(0)
  for (let index = 0; index < samples.length; index += 1) {
    const envelope = (1 - index / samples.length) ** 2
    samples[index] = (Math.random() * 2 - 1) * envelope * profile.noise
  }
  const noiseSource = ctx.createBufferSource()
  const noiseGain = ctx.createGain()
  noiseSource.buffer = noiseBuffer
  noiseGain.gain.setValueAtTime(profile.gain, now)
  noiseGain.gain.exponentialRampToValueAtTime(0.0001, now + profile.duration)

  oscillator.connect(toneGain).connect(master)
  noiseSource.connect(filter).connect(noiseGain).connect(master)
  master.connect(ctx.destination)
  oscillator.start(now)
  noiseSource.start(now)
  oscillator.stop(now + profile.duration)
  noiseSource.stop(now + profile.duration)
}
