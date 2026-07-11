import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const sampleRate = 8_000

function infoChunk(id, value) {
  const text = Buffer.from(`${value}\0`, 'utf8')
  const padded = text.length % 2 ? Buffer.concat([text, Buffer.alloc(1)]) : text
  const header = Buffer.alloc(8)
  header.write(id, 0)
  header.writeUInt32LE(text.length, 4)
  return Buffer.concat([header, padded])
}

function taggedSilentWav(title) {
  const fmt = Buffer.alloc(24)
  fmt.write('fmt ', 0)
  fmt.writeUInt32LE(16, 4)
  fmt.writeUInt16LE(1, 8)
  fmt.writeUInt16LE(1, 10)
  fmt.writeUInt32LE(sampleRate, 12)
  fmt.writeUInt32LE(sampleRate, 16)
  fmt.writeUInt16LE(1, 20)
  fmt.writeUInt16LE(8, 22)
  const info = Buffer.concat([
    Buffer.from('INFO'),
    infoChunk('INAM', title),
    infoChunk('IART', 'Grouping Test Artist'),
    infoChunk('IPRD', 'Same Album Metadata'),
    infoChunk('ICRD', '2001')
  ])
  const listHeader = Buffer.alloc(8)
  listHeader.write('LIST', 0)
  listHeader.writeUInt32LE(info.length, 4)
  const samples = Buffer.alloc(sampleRate, 128)
  const dataHeader = Buffer.alloc(8)
  dataHeader.write('data', 0)
  dataHeader.writeUInt32LE(samples.length, 4)
  const body = Buffer.concat([fmt, listHeader, info, dataHeader, samples])
  const riff = Buffer.alloc(12)
  riff.write('RIFF', 0)
  riff.writeUInt32LE(body.length + 4, 4)
  riff.write('WAVE', 8)
  return Buffer.concat([riff, body])
}

const root = resolve('.test-grouping-library')
await rm(root, { recursive: true, force: true })
for (const [folder, title] of [['Original Folder', 'First Track'], ['Second Folder', 'Second Track']]) {
  const directory = resolve(root, folder)
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, `${title}.wav`), taggedSilentWav(title))
}
console.log(`Generated silent grouping-review library in ${root}`)
