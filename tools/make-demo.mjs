// Compone la cinta de bienvenida en room/public/demo.
import { _electron } from 'playwright-core'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compose, wav } from './synth.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), out = join(root, 'room', 'public', 'demo'), tmp = join(root, '.work', 'demo.wav')
mkdirSync(out, { recursive: true })
const list = [['Enciende la luz', 'lofi', 'primera-luz', 118], ['Autopista de noche', 'drive', 'autopista-9', 132], ['Dale la vuelta', 'dusk', 'vuelta-4', 141], ['Lluvia en la antena', 'drift', 'antena-2', 124]]
const meta = list.map(([title, style, seed, sec], i) => {
  writeFileSync(tmp, wav(compose(seed, style, sec)))
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', tmp, '-c:a', 'libopus', '-b:a', '104k', join(out, `${i + 1}.opus`)])
  return { title, duration: sec }
})
rmSync(tmp)
writeFileSync(join(out, 'demo.json'), JSON.stringify(meta, null, 1))

const app = await _electron.launch({ executablePath: join(root, 'node_modules/electron/dist/electron.exe'), args: [join(root, 'tools', 'blank.cjs')] })
const page = await app.firstWindow()
await page.setContent('<canvas id=c width=1000 height=1000></canvas>')
const b64 = await page.evaluate(() => {
  const g = document.querySelector('#c').getContext('2d'), W = 1000
  const sky = g.createLinearGradient(0, 0, 0, 640)
  sky.addColorStop(0, '#16283f'); sky.addColorStop(0.55, '#7a3f58'); sky.addColorStop(1, '#f08a4b')
  g.fillStyle = sky; g.fillRect(0, 0, W, W)
  // un carrete como sol que se pone tras los tejados
  g.fillStyle = '#ffd08a'; g.beginPath(); g.arc(500, 520, 250, 0, 7); g.fill()
  g.fillStyle = '#c4522f'; g.beginPath(); g.arc(500, 520, 92, 0, 7); g.fill()
  g.fillStyle = '#ffd08a'; for (let i = 0; i < 6; i++) { g.save(); g.translate(500, 520); g.rotate(i * Math.PI / 3 + .3); g.fillRect(-12, 52, 24, 44); g.restore() }
  g.fillStyle = '#121a26'; let x = 0, k = 7
  while (x < W) { k = (k * 73 + 11) % 97; const w = 60 + k, h = 170 + (k * 37) % 210; g.fillRect(x, W - h, w, h); if (k % 3 === 0) { g.fillRect(x + w / 2, W - h - 70, 4, 70); g.fillRect(x + w / 2 - 22, W - h - 58, 48, 3); g.fillRect(x + w / 2 - 15, W - h - 44, 34, 3) } g.fillStyle = '#ffca6b'; for (let y = W - h + 22; y < W - 20; y += 38) for (let q = x + 13; q < x + w - 18; q += 30) if ((q * 7 + y * 3) % 5 < 1.3) g.fillRect(q, y, 12, 17); g.fillStyle = '#121a26'; x += w }
  for (let i = 0; i < 40000; i++) { g.fillStyle = Math.random() > .5 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.055)'; g.fillRect(Math.random() * W, Math.random() * W, 2, 2) }
  return document.querySelector('#c').toDataURL('image/jpeg', .92).split(',')[1]
})
writeFileSync(join(out, 'cover.jpg'), Buffer.from(b64, 'base64'))
await app.close()
console.log('demo lista')
