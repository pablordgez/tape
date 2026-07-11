export interface WaveformEnvelopePoint {
  minimum: number
  maximum: number
}

export function waveformEnvelope(samples: Float32Array, columns: number): WaveformEnvelopePoint[] {
  const safeColumns = Math.max(1, Math.min(columns, samples.length))
  const result: WaveformEnvelopePoint[] = []
  for (let column = 0; column < safeColumns; column += 1) {
    const start = Math.floor(column / safeColumns * samples.length)
    const end = Math.max(start + 1, Math.floor((column + 1) / safeColumns * samples.length))
    let minimum = 1
    let maximum = -1
    for (let index = start; index < end; index += 1) {
      const sample = samples[index] ?? 0
      minimum = Math.min(minimum, sample)
      maximum = Math.max(maximum, sample)
    }
    result.push({ minimum, maximum })
  }
  return result
}

export function appendWaveformHistory(history: WaveformEnvelopePoint[], samples: Float32Array, columns: number, limit: number): void {
  history.push(...waveformEnvelope(samples, columns))
  if (history.length > limit) history.splice(0, history.length - limit)
}

export function averageSignalBand(data: Uint8Array, startRatio: number, endRatio: number): number {
  const start = Math.max(0, Math.min(data.length - 1, Math.floor(data.length * startRatio)))
  const end = Math.max(start + 1, Math.min(data.length, Math.ceil(data.length * endRatio)))
  let sum = 0
  for (let index = start; index < end; index += 1) sum += data[index] ?? 0
  return sum / Math.max(1, end - start) / 255
}
