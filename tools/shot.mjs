// Abre la app compilada fuera de pantalla, ejecuta pasos y captura.
// node tools/shot.mjs salida[.png] "expresión js con __tape" [espera ms] ...   (repetible en tríos)
import { _electron } from 'playwright-core'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { mkdirSync } from 'node:fs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, '.work', 'shots')
mkdirSync(out, { recursive: true })
export async function launch(env = {}) {
  const app = await _electron.launch({
    // TAPE_EXE prueba el ejecutable ya empaquetado
    executablePath: process.env.TAPE_EXE ?? join(root, 'node_modules/electron/dist/electron.exe'),
    args: process.env.TAPE_EXE ? [] : [root], cwd: root,
    env: { ...process.env, TAPE_TEST: '1', TAPE_DATA: join(root, '.work', 'profile'), ...env }
  })
  const page = await app.firstWindow()
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/Autofill|Security Warning/.test(m.text())) console.log(`[${m.type()}]`, m.text().slice(0, 1500)) })
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack ?? e.message))
  await page.waitForFunction(() => window.__tape, null, { timeout: 60000 })
  return { app, page }
}
export const shot = (page, name) => page.screenshot({ path: join(out, name.endsWith('.png') ? name : name + '.png') })

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { app, page } = await launch()
  const a = process.argv.slice(2)
  process.on("uncaughtException", async (e) => { console.log(e); await app.close(); process.exit(1) })
  for (let i = 0; i < a.length; i += 3) {
    if (a[i + 1]) { const r = await page.evaluate(`(async()=>{const {stage,lighting,room,win,VIEWS,ticker,house,lib,shelf,player,hifi,tv,engine,bench,mixer,craft,manual,hud,walkman,hands,set}=__tape;const wait=(s)=>new Promise(r=>setTimeout(r,s*1000)); ${a[i + 1]}})()`); if (r !== undefined) console.log(a[i], JSON.stringify(r)) }
    await page.waitForTimeout(Number(a[i + 2] ?? 1500))
    await shot(page, a[i])
  }
  await app.close()
}
