// Convierte los mapas de luz crudos del horneado a WebP. Uso: node workshop/pack.mjs
import { execFileSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const out = join(here, '..', 'room', 'public', 'models')
const { size } = JSON.parse(readFileSync(join(out, 'light.json'), 'utf8'))
for (const atlas of ['arch', 'furn']) {
  for (const i of [0, 1]) {
    const raw = join(here, '..', '.work', `lm_${atlas}_${i}.raw`)
    if (!existsSync(raw)) continue
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${size}x${size}`, '-i', raw,
      '-c:v', 'libwebp', '-quality', '93', '-compression_level', '5', join(out, `lm_${atlas}_${i}.webp`)])
  }
}
