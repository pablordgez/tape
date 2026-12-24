// Dibuja el icono de la app en room/public/icon.png
import { _electron } from 'playwright-core'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
const root = join(import.meta.dirname, '..')
const app = await _electron.launch({ executablePath: join(root, 'node_modules/electron/dist/electron.exe'), args: [join(root, 'tools', 'blank.cjs')] })
const page = await app.firstWindow()
await page.setContent('<canvas id=c width=1024 height=1024></canvas>')
const b = await page.evaluate(() => {
  const g = document.querySelector('#c').getContext('2d'), rr = (x, y, w, h, r) => { g.beginPath(); g.roundRect(x, y, w, h, r) }
  // cuarto petróleo con la luz de la persiana
  const bg = g.createLinearGradient(0, 0, 1024, 1024); bg.addColorStop(0, '#2f6d6a'); bg.addColorStop(1, '#0f2f33')
  rr(32, 32, 960, 960, 210); g.fillStyle = bg; g.fill(); g.save(); g.clip()
  g.translate(512, 512); g.rotate(-0.12); g.fillStyle = 'rgba(255,190,110,.20)'; for (let i = -7; i < 8; i++) g.fillRect(-900, i * 104, 1800, 48); g.restore()
  g.save(); g.translate(512, 520); g.rotate(-0.10)
  g.shadowColor = 'rgba(0,0,0,.5)'; g.shadowBlur = 60; g.shadowOffsetY = 34
  rr(-390, -250, 780, 500, 34); g.fillStyle = '#19191b'; g.fill(); g.shadowColor = 'transparent'
  const e = g.createLinearGradient(0, -250, 0, 250); e.addColorStop(0, 'rgba(255,255,255,.26)'); e.addColorStop(.08, 'rgba(255,255,255,.03)'); e.addColorStop(1, 'rgba(0,0,0,.35)'); g.fillStyle = e; g.fill()
  rr(-346, -212, 692, 322, 20); g.fillStyle = '#efe4ca'; g.fill(); g.save(); g.clip()
  ;['#d9491a', '#efa93b', '#2f7f7a'].forEach((c, i) => { g.fillStyle = c; g.fillRect(-346, -60 + i * 46, 692, 46) }); g.restore()
  g.fillStyle = '#19191b'; g.beginPath(); g.arc(-284, -146, 34, 0, 7); g.fill(); g.fillStyle = '#efe4ca'; g.font = '900 46px Arial Black, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('A', -284, -143)
  g.fillStyle = '#19191b'; g.fillRect(-226, -160, 480, 9); g.fillRect(-226, -118, 330, 9)
  rr(-236, -54, 472, 126, 63); g.fillStyle = '#19191b'; g.fill(); rr(-76, -30, 152, 78, 12); g.fillStyle = '#5a3524'; g.fill(); rr(10, -30, 66, 78, 12); g.fillStyle = '#c9c4b4'; g.fill()
  for (const x of [-160, 160]) { g.fillStyle = '#f7f1e2'; g.beginPath(); g.arc(x, 9, 46, 0, 7); g.fill(); g.fillStyle = '#19191b'; g.beginPath(); g.arc(x, 9, 31, 0, 7); g.fill(); g.fillStyle = '#f7f1e2'; for (let i = 0; i < 6; i++) { g.save(); g.translate(x, 9); g.rotate(i * Math.PI / 3 + .25); g.fillRect(-5, 16, 10, 18); g.restore() } }
  g.fillStyle = 'rgba(255,255,255,.07)'; g.beginPath(); g.moveTo(-250, 250); g.lineTo(-214, 146); g.lineTo(214, 146); g.lineTo(250, 250); g.fill(); g.fillStyle = '#0b0b0c'; for (const x of [-150, -78, 78, 150]) { g.beginPath(); g.arc(x, 202, 17, 0, 7); g.fill() }
  for (const [x, y] of [[-360, -222], [360, -222], [-360, 222], [360, 222]]) { g.fillStyle = '#b9b7b0'; g.beginPath(); g.arc(x, y, 13, 0, 7); g.fill() }
  g.restore()
  return document.querySelector('#c').toDataURL('image/png').split(',')[1]
})
writeFileSync(join(root, 'room/public/icon.png'), Buffer.from(b, 'base64'))
await app.close()
