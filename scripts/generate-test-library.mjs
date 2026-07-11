import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const sampleRate = 44_100
const channels = 2
const bitsPerSample = 16
const seconds = 8

function makeWav(leftFrequency, rightFrequency) {
  const frames = sampleRate * seconds
  const dataBytes = frames * channels * bitsPerSample / 8
  const buffer = Buffer.alloc(44 + dataBytes)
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

  for (let frame = 0; frame < frames; frame += 1) {
    const time = frame / sampleRate
    const envelope = Math.min(1, time * 4, (seconds - time) * 4)
    const pulse = 0.68 + Math.sin(2 * Math.PI * 2.1 * time) * 0.22
    const left = Math.sin(2 * Math.PI * leftFrequency * time) * envelope * pulse * 0.35
    const right = Math.sin(2 * Math.PI * rightFrequency * time) * envelope * (1 - pulse * 0.22) * 0.35
    const offset = 44 + frame * 4
    buffer.writeInt16LE(Math.round(left * 32767), offset)
    buffer.writeInt16LE(Math.round(right * 32767), offset + 2)
  }

  return buffer
}

function makeHiResWav(leftFrequency, rightFrequency) {
  const hiResRate = 96_000
  const hiResBits = 24
  const hiResSeconds = 2
  const frames = hiResRate * hiResSeconds
  const bytesPerSample = 3
  const dataBytes = frames * channels * bytesPerSample
  const buffer = Buffer.alloc(44 + dataBytes)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + dataBytes, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(channels, 22)
  buffer.writeUInt32LE(hiResRate, 24)
  buffer.writeUInt32LE(hiResRate * channels * bytesPerSample, 28)
  buffer.writeUInt16LE(channels * bytesPerSample, 32)
  buffer.writeUInt16LE(hiResBits, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(dataBytes, 40)
  for (let frame = 0; frame < frames; frame += 1) {
    const time = frame / hiResRate
    const envelope = Math.min(1, time * 5, (hiResSeconds - time) * 5)
    const left = Math.round(Math.sin(2 * Math.PI * leftFrequency * time) * envelope * 7_000_000)
    const right = Math.round(Math.sin(2 * Math.PI * rightFrequency * time) * envelope * 7_000_000)
    const offset = 44 + frame * channels * bytesPerSample
    buffer.writeIntLE(left, offset, bytesPerSample)
    buffer.writeIntLE(right, offset + bytesPerSample, bytesPerSample)
  }
  return buffer
}

const albumDirectory = resolve('.test-library', 'Calibration Signals')
await rm(albumDirectory, { recursive: true, force: true })
await mkdir(albumDirectory, { recursive: true })
await Promise.all([
  writeFile(resolve(albumDirectory, '01 Ultrasonic Stereo A.wav'), makeWav(21_000, 21_500)),
  writeFile(resolve(albumDirectory, '02 Ultrasonic Stereo B.wav'), makeWav(20_800, 21_300)),
  writeFile(resolve(albumDirectory, '03 Hi-Resolution Ultrasonic 96k 24bit.wav'), makeHiResWav(30_000, 34_000)),
  writeFile(resolve(albumDirectory, 'cover.png'), Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAALUlEQVR4nO3PQQ0AIBDAsAP/nuGNAvZoFSzZOjNnyNi1dgfgUQBeBeBVAF4F4FUAXgXgVQBeA3H0AVzT3GQAAAAASUVORK5CYII=', 'base64'))
])
console.log(`Generated deterministic stereo test library in ${albumDirectory}`)
