// Biblioteca de prueba en .work/musica: discos inventados, con carátulas dibujadas y música sintetizada.
import { _electron } from 'playwright-core'
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { compose, rng, wav } from './synth.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '.work', 'musica'), tmp = join(root, '.work', 'tmp')
const long = process.argv.includes('--largos')
if (!long) rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true }); mkdirSync(tmp, { recursive: true })

const A = ['Los Días Raros', 'Marina Sol', 'Coastal Drive', 'Neón Interior', 'The Paper Lanterns', 'Autopista 7', 'Vera Quiroga', 'Slow Tides', 'Radio Prisma', 'Casa Abierta', 'Night Bus', 'Kosmonauta', 'Ana y el Eco', 'Velvet Parking', 'Domingo Club', 'Hiroshi Tanabe', 'Glass Harbour', 'Luz de Gas', 'Polar Bloom', 'Cinema Paradís', 'Mirador', 'The Lost Weekend', 'Estación Norte', 'Yuki & Los Trenes', 'Bossa Mecánica', 'Ghost Arcade', 'Trío Almendro', 'Nadia Ferrer', 'Saturno Beach', 'Modular Dreams']
const T = ['Verano en Diferido', 'After the Rain', 'Mapas de Humo', 'Side Streets', 'La Hora Azul', 'Tangerine', 'Postales', 'Electric Garden', 'Cuarto Creciente', 'Last Train Home', 'Sal y Neón', 'Soft Machines', 'Interiores', 'Paper Moons', 'Lo Que Queda del Día', 'Highway Hypnosis', 'Azoteas', 'Midnight Swim', 'Señales de Vida', 'Analog Heart', 'Pequeñas Tormentas', 'Golden Hour', 'Bruma', 'Room 204', 'Primeras Veces', 'Static Bloom', 'Los Años Buenos', 'Moonlit Motel', 'Ruido Blanco', 'Endless Summer Tape', 'Frontera', 'Hologram', 'Aire Acondicionado', 'Wild Palms', 'Tarde de Domingo', 'Satellite Love', 'Mareas', 'City Lights, Volume One', 'Plástico', 'Dreams in Stereo']
const S = ['Apertura', 'Ventanas', 'Slow Motion', 'Kilómetro 0', 'Polaroid', 'Nadie Llama', 'Blue Hour', 'Marea Baja', 'Neon Rain', 'Cartas', 'Ruta 66', 'Tu Contestador', 'Static', 'Ascensor', 'Winter Coat', 'Doble Pletina', 'Lluvia en el Techo', 'Fade Out', 'Cinta Virgen', 'Harbour Lights', 'Insomnio', 'Volver', 'Signal Lost', 'Terraza', 'Overdrive', 'Media Luna', 'Echo Park', 'Persianas', 'Fin']

const app = await _electron.launch({ executablePath: join(root, 'node_modules/electron/dist/electron.exe'), args: [join(root, 'tools', 'blank.cjs')] })
const page = await app.firstWindow()
await page.setContent('<canvas id=c width=900 height=900></canvas>')
const cover = (seed, artist, title) => page.evaluate(({ seed, artist, title }) => {
  let a = seed * 7919 + 13
  const r = () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const P = [['#f2e6cf', '#e4572e', '#17bebb', '#2e282a'], ['#0d1b2a', '#e0a458', '#778da9', '#e0e1dd'], ['#ffcdb2', '#6d6875', '#e5989b', '#355070'], ['#264653', '#2a9d8f', '#e9c46a', '#e76f51'], ['#f7f7f2', '#121113', '#d7263d', '#899878'], ['#3d1e6d', '#ff6f91', '#ffc75f', '#845ec2'], ['#1a1a1a', '#e8e8e8', '#ff4d00', '#666'], ['#e9f5db', '#718355', '#b5c99a', '#31572c'], ['#14213d', '#fca311', '#e5e5e5', '#000'], ['#fdf0d5', '#c1121f', '#003049', '#669bbc'], ['#f4d35e', '#0d3b66', '#ee964b', '#faf0ca'], ['#dcc5e8', '#4a2545', '#ff9b85', '#fff']]
  const [bg, c1, c2, c3] = P[Math.floor(r() * P.length)], g = document.querySelector('#c').getContext('2d'), W = 900
  g.globalAlpha = 1; g.fillStyle = bg; g.fillRect(0, 0, W, W)
  const k = seed % 9
  if (k === 0) { for (let i = 0; i < 9; i++) { g.fillStyle = [c1, c2, c3][i % 3]; g.beginPath(); g.arc(W / 2, W * .62, 420 - i * 46, Math.PI, 0); g.fill() } }
  if (k === 1) { const q = g.createLinearGradient(0, 0, 0, W); q.addColorStop(0, c3); q.addColorStop(.55, c1); q.addColorStop(.56, bg); q.addColorStop(1, c2); g.fillStyle = q; g.fillRect(0, 0, W, W); g.fillStyle = c2; g.beginPath(); g.arc(W * .6, W * .42, 150, 0, 7); g.fill() }
  if (k === 2) { for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) { g.fillStyle = [c1, c2, c3, bg][Math.floor(r() * 4)]; g.beginPath(); r() > .5 ? g.arc(x * 150 + 75, y * 150 + 75, 66, 0, 7) : g.rect(x * 150 + 9, y * 150 + 9, 132, 132); g.fill() } }
  if (k === 3) { for (let i = 0; i < 26; i++) { g.strokeStyle = [c1, c2, c3][i % 3]; g.lineWidth = 13; g.beginPath(); for (let x = 0; x <= W; x += 10) g.lineTo(x, 60 + i * 32 + Math.sin(x / 110 + i * .4) * 40 * Math.sin(x / W * 3.14)); g.stroke() } }
  if (k === 4) { g.fillStyle = c1; g.fillRect(0, W * .5, W, W * .5); g.fillStyle = c3; g.beginPath(); g.moveTo(0, W * .8); for (let x = 0; x <= W; x += 60) g.lineTo(x, W * (.45 + r() * .22)); g.lineTo(W, W); g.lineTo(0, W); g.fill(); g.fillStyle = c2; g.beginPath(); g.arc(W * .3, W * .27, 95, 0, 7); g.fill() }
  if (k === 5) { for (let i = 0; i < 60; i++) { g.globalAlpha = .55; g.fillStyle = [c1, c2, c3][Math.floor(r() * 3)]; g.save(); g.translate(r() * W, r() * W); g.rotate(r() * 6); g.fillRect(-120, -18, 240, 36); g.restore() } g.globalAlpha = 1 }
  if (k === 6) { g.fillStyle = c1; g.fillRect(60, 60, W - 120, W * .62); g.fillStyle = c2; g.beginPath(); g.ellipse(W / 2, W * .39, 190, 240, .3, 0, 7); g.fill(); g.fillStyle = c3; g.beginPath(); g.ellipse(W * .56, W * .33, 80, 100, -.4, 0, 7); g.fill() }
  if (k === 7) { for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? c1 : c2; g.save(); g.translate(W / 2, W / 2); g.rotate(i / 14 * 6.283); g.beginPath(); g.moveTo(0, 0); g.lineTo(900, -200); g.lineTo(900, 200); g.fill(); g.restore() } g.fillStyle = c3; g.beginPath(); g.arc(W / 2, W / 2, 170, 0, 7); g.fill() }
  if (k === 8) { g.fillStyle = c3; g.fillRect(0, 0, W, W); g.fillStyle = c1; g.font = '900 780px Arial Black'; g.textAlign = 'center'; g.fillText(title[0], W / 2, 730) }
  g.textAlign = 'left'
  const dark = [bg, c3][k === 8 || k === 1 ? 1 : 0]
  const n = parseInt(dark.slice(1).padEnd(6, dark.slice(1)), 16), L = ((n >> 16) + ((n >> 8) & 255) + (n & 255)) / 3
  g.fillStyle = L > 130 ? '#111' : '#fff'
  if (k !== 8) { g.font = `${r() > .5 ? '700 64px Georgia' : '900 60px Arial'}`; g.fillText(title, 58, 104, 780); g.font = '500 36px Arial'; g.fillText(artist, 60, 154, 780) } else { g.font = '700 40px Arial'; g.fillText(artist + ' — ' + title, 50, 860, 800) }
  for (let i = 0; i < 26000; i++) { g.fillStyle = `rgba(${r() > .5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(r() * W, r() * W, 2, 2) }
  return document.querySelector('#c').toDataURL('image/jpeg', .9).split(',')[1]
}, { seed, artist, title })

const ff = (args) => { const p = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args]); if (p.status) throw new Error(p.stderr.toString()) }
// cuatro lechos cortos que se reutilizan recortados, para que la biblioteca ocupe poco
const beds = ['dusk', 'drive', 'lofi', 'drift'].map((s, i) => { const f = join(tmp, `bed${i}.wav`); writeFileSync(f, wav(compose(100 + i, s, 95))); return f })
const full = long ? 0 : process.argv.includes('--grande') ? 400 : 132
const FMT = [['mp3', ['-c:a', 'libmp3lame', '-b:a', '64k']], ['flac', ['-c:a', 'flac', '-ar', '22050']], ['opus', ['-c:a', 'libopus', '-b:a', '48k']], ['m4a', ['-c:a', 'aac', '-b:a', '64k']], ['ogg', ['-c:a', 'libvorbis', '-q:a', '1']]]
for (let i = 0; i < full; i++) {
  const r = rng(i + 1), artist = A[Math.floor(i * 0.41 + r() * 3) % A.length], title = T[(i * 7 + 3) % T.length] + (i >= T.length ? ['', ' II', ' (En Vivo)', ' Sessions', ', Vol. 2'][Math.floor(i / T.length) % 5] : '')
  const dir = join(out, artist, title.replace(/[^\p{L}\p{N} ,().-]/gu, ''))
  mkdirSync(dir, { recursive: true })
  const jpg = join(tmp, 'c.jpg')
  const art = i % 11 !== 10
  if (art) writeFileSync(jpg, Buffer.from(await cover(i, artist, title), 'base64'))
  const n = 3 + Math.floor(r() * 5), [ext, enc] = FMT[i % FMT.length]
  for (let t = 1; t <= n; t++) {
    const s = S[Math.floor(r() * S.length)], len = 14 + r() * 46
    const f = join(dir, `${String(t).padStart(2, '0')} ${s}.${ext}`)
    const embed = art && (ext === 'mp3' || ext === 'flac')
    ff(['-ss', String(r() * 30), '-t', String(len), '-i', beds[(i + t) % 4], ...(embed ? ['-i', jpg, '-map', '0:a', '-map', '1:v', '-c:v', 'copy', '-disposition:v', 'attached_pic'] : []), ...enc,
      '-metadata', `title=${s}`, '-metadata', `artist=${artist}`, '-metadata', `album=${title}`, '-metadata', `album_artist=${artist}`, '-metadata', `track=${t}/${n}`, '-metadata', `date=${1976 + Math.floor(r() * 22)}`, f])
    if (art && !embed && t === 1) writeFileSync(join(dir, 'cover.jpg'), Buffer.from(await cover(i, artist, title), 'base64'))
  }
}
// discos de duración real para probar caras completas, cambio de cara y formatos menos corrientes
for (const [i, [artist, title, ext, enc]] of [['Marina Sol', 'Larga Duración', 'mp3', ['-c:a', 'libmp3lame', '-b:a', '160k']], ['Hiroshi Tanabe', 'Shinjuku 3AM', 'm4a', ['-c:a', 'alac']], ['Slow Tides', 'Pacific Standard Time', 'aiff', ['-c:a', 'pcm_s24be', '-write_id3v2', '1']]].entries()) {
  const dir = join(out, artist, title); mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'folder.jpg'), Buffer.from(await cover(900 + i * 4, artist, title), 'base64'))
  for (let t = 1; t <= (i ? 4 : 11); t++) {
    const w = join(tmp, 'long.wav'); writeFileSync(w, wav(compose(`${title}${t}`, ['dusk', 'lofi', 'drive', 'drift'][(t + i) % 4], i ? 60 : 150 + t * 11)))
    ff(['-i', w, ...enc, '-metadata', `title=${S[(t * 5 + i) % S.length]}`, '-metadata', `artist=${artist}`, '-metadata', `album=${title}`, '-metadata', `album_artist=${artist}`, '-metadata', `track=${t}`, '-metadata', 'date=1987', join(dir, `${String(t).padStart(2, '0')}.${ext}`)])
  }
}
await app.close()
console.log(existsSync(out) ? 'biblioteca lista' : 'falló')
