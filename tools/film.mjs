// Tira de fotogramas de una acción, para juzgar el movimiento. node tools/film.mjs nombre "js" [intervalo ms] [n] ["js previo"]
import { execFileSync } from 'node:child_process'
import { join } from 'node:path'
import { launch } from './shot.mjs'
const [name, js, gap = '150', n = '16', pre = ''] = process.argv.slice(2)
const { app, page } = await launch({ TAPE_SIZE: '960x540' })
const scope = 'const {stage,lighting,room,win,VIEWS,ticker,house,lib,shelf,player,hifi,tv,engine,bench,mixer,craft,manual,hud,walkman,hands,set}=__tape;const wait=(s)=>new Promise(r=>setTimeout(r,s*1000));'
await page.waitForTimeout(1500)
if (pre) await page.evaluate(`(async()=>{${scope}${pre}})()`)
const dir = join(import.meta.dirname, '..', '.work', 'film')
await import('node:fs').then((f) => { f.rmSync(dir, { recursive: true, force: true }); f.mkdirSync(dir, { recursive: true }) })
await page.evaluate(`{${scope}(async()=>{${js}})()}`)
const t0 = Date.now()
for (let i = 0; i < Number(n); i++) { await page.waitForTimeout(Math.max(0, t0 + i * Number(gap) - Date.now())); await page.screenshot({ path: join(dir, `${String(i).padStart(2, '0')}.png`) }) }
console.log('fotogramas en', Date.now() - t0, 'ms')
await app.close()
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(dir, '%02d.png'), '-vf', 'scale=500:-1,tile=4x' + Math.ceil(Number(n) / 4), join(dir, '..', `film-${name}.png`)])
