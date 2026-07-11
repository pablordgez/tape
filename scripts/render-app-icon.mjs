import { mkdir } from 'node:fs/promises'
import sharp from 'sharp'

await mkdir('build/icons', { recursive: true })
const source = 'build/icon.svg'
await sharp(source, { density: 256 }).resize(1024, 1024).png().toFile('build/icon.png')
for (const size of [16, 32, 48, 64, 128, 256, 512]) {
  await sharp(source, { density: 256 }).resize(size, size).png().toFile(`build/icons/${size}x${size}.png`)
}
