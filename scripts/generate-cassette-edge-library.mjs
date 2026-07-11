import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const sampleRate = 8_000
const channels = 1
const bitsPerSample = 8

function makeSilentWav(minutes) {
  const frames = Math.round(sampleRate * minutes * 60)
  const dataBytes = frames * channels * bitsPerSample / 8
  const buffer = Buffer.alloc(44 + dataBytes, 128)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate * channels * bitsPerSample / 8, 28)
  buffer.writeUInt16LE(channels * bitsPerSample / 8, 32)
  buffer.writeUInt16LE(bitsPerSample, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)
  return buffer
}

const root = resolve('.test-cassette-edges')
const multi = resolve(root, 'Long Box Set')
const incompatible = resolve(root, 'Unspoolable Recording')
await rm(root, { recursive: true, force: true })
await mkdir(multi, { recursive: true })
await mkdir(incompatible, { recursive: true })

for (const [name, minutes] of [
  ['01 Silent Reel One.wav', 50],
  ['02 Silent Reel Two.wav', 50],
  ['03 Silent Reel Three.wav', 50]
]) {
  await writeFile(resolve(multi, name), makeSilentWav(minutes))
}
await writeFile(resolve(incompatible, '01 Silent Sixty One Minute Piece.wav'), makeSilentWav(61))

console.log(`Generated silent cassette edge-case library in ${root}`)
