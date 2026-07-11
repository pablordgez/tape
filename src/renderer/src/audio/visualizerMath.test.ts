import { describe, expect, it } from 'vitest'
import { appendWaveformHistory, averageSignalBand, waveformEnvelope } from './visualizerMath'

describe('rolling visualizer analysis', () => {
  it('preserves positive and negative waveform events in chronological columns', () => {
    const envelope = waveformEnvelope(new Float32Array([-0.8, 0.2, -0.1, 0.9]), 2)
    expect(envelope[0]?.minimum).toBeCloseTo(-.8)
    expect(envelope[0]?.maximum).toBeCloseTo(.2)
    expect(envelope[1]?.minimum).toBeCloseTo(-.1)
    expect(envelope[1]?.maximum).toBeCloseTo(.9)
  })

  it('moves old waveform history off the left edge at a fixed limit', () => {
    const history = [{ minimum: -0.1, maximum: 0.1 }]
    appendWaveformHistory(history, new Float32Array([-1, 1, -0.5, 0.5]), 2, 2)
    expect(history).toEqual([{ minimum: -1, maximum: 1 }, { minimum: -0.5, maximum: 0.5 }])
  })

  it('derives normalized musical-band energy', () => {
    expect(averageSignalBand(new Uint8Array([0, 64, 128, 255]), 0.5, 1)).toBeCloseTo(0.751, 2)
  })
})
