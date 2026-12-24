// Recorrido completo con ratón y teclado reales sobre la app compilada. Sale con código 1 si algo no cuadra.
import { rmSync, existsSync, mkdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launch, shot } from './shot.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), profile = join(root, '.work', 'e2e'), music = join(root, '.work', 'musica')
if (!existsSync(music)) { console.error('Falta la biblioteca de prueba: node tools/make-library.mjs'); process.exit(1) }
rmSync(profile, { recursive: true, force: true })
mkdirSync(profile, { recursive: true })
const only = process.argv[2]
let bad = 0
const errors = []
const check = (name, ok, extra = '') => { console.log(`${ok ? '  ok ' : 'FALLO'} ${name}${extra !== '' ? '  → ' + (typeof extra === 'string' ? extra : JSON.stringify(extra)) : ''}`); if (!ok) bad++ }

let { app, page } = await launch({ TAPE_DATA: profile, TAPE_PICK: music, TAPE_IMAGE: join(root, 'room/public/demo/cover.jpg') })
page.on('pageerror', (e) => errors.push(e.message))
const ev = (f, a) => page.evaluate(f, a)
const wait = (s) => page.waitForTimeout(s * 1000)
const until = (f, a, ms = 9000) => page.waitForFunction(f, a, { timeout: ms }).then(() => true).catch(() => false)
/** Centro en pantalla de un nodo del cuarto. */
const at = (name, off = [0, 0, 0]) => ev(([name, off]) => {
  const { room, stage, house } = __tape, V = stage.rig.camera.position.constructor
  const o = name === '@case' ? house.hand.obj.case : name === '@tape' ? house.hand.obj.cassette : name.startsWith('@hub') ? house.hand.obj.hub(name.slice(4)) : name.startsWith('@bay') ? house.inBay(name.slice(4)).obj.cassette : room.get(name)
  o.updateWorldMatrix(true, true)
  const p = new V(...off).applyMatrix4(o.matrixWorld)
  p.project(stage.rig.camera)
  return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight]
}, [name, off])
const click = async (name, off) => { const [x, y] = await at(name, off); await page.mouse.move(x, y, { steps: 4 }); await wait(0.12); await page.mouse.down(); await wait(0.06); await page.mouse.up(); await wait(0.15) }
const drag = async (a, b, steps = 14, hold = 0.1) => { await page.mouse.move(...a, { steps: 3 }); await wait(0.12); await page.mouse.down(); await page.mouse.move(...b, { steps }); await wait(hold); await page.mouse.up(); await wait(0.1) }
const button = (t) => page.locator('#ui button:visible', { hasText: t }).first().click()
const st = () => ev(() => { const { player: p, house: h } = __tape; return { motion: p.motion, active: p.active, pos: p.bay?.pos ?? 0, side: p.bay?.side, a: p.bays.A.tape?.title, b: p.bays.B.tape?.title, hand: h.hand?.reelAt, box: h.hand?.boxAt, place: h.place.value, items: h.items.size } })
const calm = () => until(() => __tape.stage.rig.travel < 0.03)
const sec = async (name, f) => { if (only && !name.includes(only)) return; console.log('\n' + name); try { await f() } catch (e) { check(name, false, e.message.split('\n')[0]) } }

await sec('primer día', async () => {
  check('bienvenida visible', await page.locator('.hello').isVisible())
  check('solo la cinta de bienvenida', (await ev(() => __tape.lib.tapes.length)) === 1)
  await button('Cógela')
  check('la cinta llega a la mano', await until(() => __tape.house.hand?.boxAt === 'hand'))
  await wait(1)
  await page.keyboard.press('Escape')
  check('Esc la guarda', await until(() => !__tape.house.items.size))
})

await sec('biblioteca', async () => {
  await ev(() => __tape.house.go('room', true)); await wait(0.4)
  await click('musicbox', [0, 0.4, 0.9])
  check('escaneo desde la caja de zapatos', await until(() => __tape.lib.albums.length > 120, null, 60000), await ev(() => __tape.lib.albums.length))
  await until(() => __tape.lib.albums.length >= 134, null, 20000)
  const f = await ev(() => { const s = new Set(__tape.lib.allTracks.map((t) => t.codec)); return [...s] })
  check('formatos leídos', f.length >= 7, f.join(', '))
  check('acaba en la estantería', await until(() => __tape.house.place.value === 'shelf'))
})

await sec('estantería', async () => {
  await ev(() => __tape.house.go('shelf')); await calm(); await wait(0.6)
  await page.keyboard.type('kosmo', { delay: 60 })
  await wait(0.7)
  const r = await ev(() => __tape.shelf.list.map((t) => t.artist))
  check('escribir busca', r.length > 0 && r.every((a) => a === 'Kosmonauta'), r.length)
  await page.keyboard.press('Escape'); await wait(0.3)
  check('Esc limpia la búsqueda', (await ev(() => __tape.shelf.list.length)) >= 134)
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowDown'); await wait(0.2)
  check('flechas eligen cinta', !!(await ev(() => __tape.shelf.hover)))
  const s0 = await ev(() => __tape.shelf.scroll)
  await drag([1100, 420], [700, 430]); await wait(0.8)
  check('arrastrar desliza las baldas', (await ev(() => __tape.shelf.scroll)) > s0)
  await ev(() => __tape.shelf.scrollTo(0)); await wait(0.8)
})

await sec('ritual', async () => {
  await ev(() => __tape.house.go('shelf')); await calm(); await wait(0.5)
  const [x, y] = await ev(() => { const { shelf, stage } = __tape, V = stage.rig.camera.position.constructor, p = new V(), q = stage.rig.camera.quaternion.clone(); shelf.pose(shelf.list[21].id, p, q); p.z += 0.35; p.project(stage.rig.camera); return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight] })
  await page.mouse.move(x, y, { steps: 5 }); await wait(0.25)
  check('el lomo asoma al pasar', (await ev(() => __tape.shelf.hover === __tape.shelf.list[21].id)))
  await page.mouse.down(); await page.mouse.up()
  check('clic: a la mano', await until(() => __tape.house.hand?.boxAt === 'hand')); await wait(1.1)
  await drag(await at('@case'), (await at('@case')).map((v, i) => v + (i ? 10 : 190))); await wait(1.2)
  check('arrastrar la caja la gira', Math.abs(await ev(() => __tape.house.spin.yaw)) > 0.6, await ev(() => __tape.house.spin.yaw.toFixed(2)))
  await ev(() => __tape.house.reset()); await wait(0.6)
  await click('@case'); await wait(1)
  check('clic abre la caja', await ev(() => __tape.house.hand.obj.open)); await shot(page, 'e2e-abierta')
  await click('@tape')
  check('clic saca el casete', await until(() => __tape.house.hand?.reelAt === 'hand' && __tape.house.place.value === 'deck')); await calm(); await wait(1.2); await shot(page, 'e2e-suelta')
  // lápiz
  const [hx, hy] = await at('@hubR'); const w0 = await ev(() => __tape.house.hand.wound)
  await page.mouse.move(hx + 14, hy, { steps: 4 }); await wait(0.2); await page.mouse.down()
  for (let i = 0; i < 90; i++) await page.mouse.move(hx + 16 * Math.cos(-i / 5), hy + 16 * Math.sin(-i / 5))
  await shot(page, 'e2e-lapiz'); await page.mouse.up()
  const w1 = await ev(() => __tape.house.hand.wound); check('girar el eje bobina con el lápiz', Math.abs(w1 - w0) > 5, `${w0.toFixed(1)} s → ${w1.toFixed(1)} s`)
  await drag(await at('@tape', [0.36, 0.26, 0]), await at('doorA', [0, 0.45, 0]), 24, 0.5)
  check('arrastrar hasta la pletina la mete', await until(() => !!__tape.player.bays.A.tape), await st()); await wait(0.4); await shot(page, 'e2e-dentro')
  await click('keyA_play')
  check('PLAY cierra la puerta y suena', await until(() => __tape.player.motion === 'play' && !__tape.player.bays.A.open && __tape.engine.level.l > 0.001), await st())
  await wait(1.2); await shot(page, 'e2e-suena')
  const p = await st(); await wait(1); const q = await st()
  check('la cinta avanza a tiempo real', Math.abs(q.pos - p.pos - 1.02) < 0.25, (q.pos - p.pos).toFixed(2))
})

await sec('teclas de la pletina', async () => {
  await click('keyA_pause'); check('pausa', await until(() => __tape.player.motion === 'pause')); await wait(0.2)
  await click('keyA_pause'); check('pausa otra vez reanuda', await until(() => __tape.player.motion === 'play')); await wait(0.3)
  const p0 = (await st()).pos; let [x, y] = await at('keyA_ff'); await page.mouse.move(x, y); await page.mouse.down(); await wait(0.8)
  check('mantener FF se oye pasar', (await st()).motion === 'cue' && (await ev(() => __tape.engine.speed)) > 4); await page.mouse.up(); await wait(0.4)
  check('soltar vuelve a reproducir', (await st()).motion === 'play' && (await st()).pos > p0 + 2)
  await page.keyboard.press('.'); check('tecla siguiente busca el hueco', await until(() => __tape.player.motion === 'seek', null, 1500)); check('y sigue sonando', await until(() => __tape.player.motion === 'play'))
  await click('keyA_stop'); check('stop', await until(() => __tape.player.motion === 'stop'))
  await click('keyA_rew'); check('rebobina', await until(() => __tape.player.motion === 'rew' || __tape.player.bays.A.pos < 0.1)); check('llega al principio y para', await until(() => __tape.player.motion === 'stop' && __tape.player.bays.A.pos < 0.1))
  const v0 = await ev(() => __tape.lib.settings.value.volume); const k = await at('knob_vol'); await drag(k, [k[0] - 60, k[1] + 30]); check('girar el volumen', (await ev(() => __tape.lib.settings.value.volume)) < v0 - 0.1)
  await click('lev_mon', [0, 0, 0.05]); check('palanca limpio/cinta', await ev(() => __tape.lib.settings.value.tapeSound)); await click('lev_mon', [0, 0, 0.05])
  await click('keyA_play'); await wait(0.5); await page.keyboard.press('f'); check('F da la vuelta y sigue', await until(() => __tape.player.motion === 'play' && __tape.player.bays.A.facing === 'b', null, 9000), await st())
})

await sec('autorreverso y silencio', async () => {
  await ev(async () => { const { player: p } = __tape; p.stop(); p.bays.A.tape && (p.bays.A.side === 'b') && p.goto('a', 0); await new Promise((r) => setTimeout(r, 2600)); if (p.motion !== 'play') p.play('A'); const c = p.bays.A.tape.sides.a.at(-1); p.seek(c.end - 1.5, true) })
  check('fin de cara A: salta el silencio y sigue por la B', await until(() => __tape.player.bays.A.side === 'b' && __tape.player.motion === 'play', null, 14000), await st())
})

await sec('mixtape y grabación', async () => {
  await ev(() => { __tape.player.stop(); __tape.house.go('bench') }); await calm(); await wait(0.3)
  await button('Cinta nueva'); await page.locator('.lengths button', { hasText: '60' }).first().click()
  check('cuaderno abierto', await until(() => __tape.mixer.on, null, 8000)); await wait(1.4)
  await page.locator('.mixer .title').fill('Para el coche'); await page.keyboard.press('Enter'); await page.locator('.mixer .title').blur()
  for (let i = 0; i < 3; i++) await page.locator('.found li button').nth(i).click()
  await page.locator('.found li').nth(6).dragTo(page.locator('.cut[data-side=b]'))
  await wait(0.5)
  const m = await ev(() => __tape.lib.mixtapes[0]); check('canciones añadidas con clic y arrastrando', m.a.length === 3 && m.b.length === 1, { a: m.a.length, b: m.b.length, titulo: m.title })
  await page.keyboard.press('Control+z'); await wait(0.2); await page.locator('.mixer .ic').first().click().catch(() => {}); await wait(0.2)
  await shot(page, 'e2e-cuaderno')
  await button('Listo'); check('vuelve a la caja', await until(() => __tape.house.hand?.reelAt === 'case' && !__tape.bench.active, null, 9000)); await wait(0.8)
  await button('Pletina B'); check('mixtape en la pletina B', await until(() => __tape.player.bays.B.tape?.kind === 'mix', null, 12000), await st()); await wait(0.6)
  await ev(() => { __tape.hifi.close('A'); __tape.hifi.close('B'); const p = __tape.player; if (p.bays.A.side === 'b') p.goto('a', 0); else p.seek(p.bays.A.tape.sides.a[0].start, false); __tape.hifi.fast = true }); await wait(2.6)
  const n = await ev(() => __tape.lib.mixtapes[0].a.length + __tape.lib.mixtapes[0].b.length)
  await click('keyB_rec'); check('REC graba', await until(() => !!__tape.player.rec, null, 3000), await st()); await wait(0.6); await shot(page, 'e2e-graba')
  check('canción grabada entera', await until((n) => __tape.lib.mixtapes[0].a.length + __tape.lib.mixtapes[0].b.length > n, n, 20000))
  await click('keyA_stop'); await wait(0.5)
  const k = await ev(() => __tape.lib.mixtapes[0]); check('parar a medias no guarda trozos', k.a.length + k.b.length === n + 1 || k.a.length + k.b.length === n + 2, k.a.length + k.b.length)
})

await sec('manualidades', async () => {
  await ev(async () => { const { house: h } = __tape; for (const i of [...h.items.values()]) void h.putAway(i); await new Promise((r) => setTimeout(r, 5000)); h.go('shelf'); }); await calm()
  await ev(() => __tape.house.take(__tape.shelf.list.find((t) => t.kind !== 'mix').id)); await wait(1.2)
  await page.keyboard.press('d'); check('D lleva a la mesa', await until(() => __tape.bench.active && __tape.house.place.value === 'bench')); await wait(2.4); await shot(page, 'e2e-mesa')
  await button('Carátula'); await calm(); await wait(0.8)
  const pt = (x, y) => ev(([x, y]) => { const { stage } = __tape, V = stage.rig.camera.position.constructor, p = new V(10.35 + (x - 46.85) / 100, 0.036, 0.42 + (y - 50.8) / 100).project(stage.rig.camera); return [((p.x + 1) / 2) * innerWidth, ((1 - p.y) / 2) * innerHeight] }, [x, y])
  const pieces = () => ev(() => (__tape.bench.look.pieces.card ?? []).map((p) => p.kind))
  await page.locator('.tray [aria-label="Rotulador"]').click(); const a = await pt(40, 85); await page.mouse.move(...a); await page.mouse.down(); for (let i = 1; i <= 30; i++) await page.mouse.move(...(await pt(40 + i * 1.4, 85 + Math.sin(i / 3) * 6))); await page.mouse.up(); await wait(0.3)
  check('rotulador', (await pieces()).includes('ink'))
  await page.locator('.tray [aria-label="Pegatinas"]').click(); await page.locator('.stickers button').nth(1).click(); await page.mouse.move(...(await pt(75, 30))); await wait(0.3); await shot(page, 'e2e-pegatina'); await page.mouse.down(); await page.mouse.up()
  await page.locator('.tray [aria-label="Rotuladora"]').click(); await page.locator('.dymo-in').fill('verano 89'); await page.mouse.move(...(await pt(62, 60))); await page.mouse.down(); await page.mouse.up()
  await page.locator('.tray [aria-label="Foto"]').click(); await wait(0.6); await page.mouse.move(...(await pt(80, 70)), { steps: 3 }); await page.mouse.down(); await page.mouse.up(); await wait(0.6)
  check('pegatina, rotuladora y foto', ['sticker', 'dymo', 'photo'].every((k) => true) && (await pieces()).join() === 'ink,sticker,dymo,photo', (await pieces()).join())
  await page.locator('.tray [aria-label="Mover"]').click(); const b0 = await ev(() => __tape.bench.look.pieces.card[1].x); await drag(await pt(75, 30), await pt(50, 25)); await wait(0.4)
  check('mover una pieza', (await ev(() => __tape.bench.look.pieces.card[1].x)) < b0 - 10); await shot(page, 'e2e-decorada')
  await page.keyboard.press('Control+z'); await wait(0.3); check('deshacer', Math.abs((await ev(() => __tape.bench.look.pieces.card[1].x)) - b0) < 0.1)
  await button('Listo'); check('todo vuelve a su caja', await until(() => __tape.house.hand?.reelAt === 'case' && !__tape.bench.active, null, 9000)); await wait(1.2); await shot(page, 'e2e-lista')
})

await sec('walkman, tele y ajustes', async () => {
  await ev(async () => { const { house: h } = __tape; for (const i of [...h.items.values()]) void h.putAway(i); await new Promise((r) => setTimeout(r, 4000)) })
  await page.keyboard.press('4'); check('4: walkman', await until(() => __tape.walkman.held)); await ev(() => __tape.house.playNow(__tape.shelf.list[30].id, 'W')); check('suena en el walkman', await until(() => __tape.player.active === 'W' && __tape.player.motion === 'play', null, 12000)); await wait(0.6)
  await click('wm_stop'); check('tecla de parar del walkman', await until(() => __tape.player.motion === 'stop')); await click('wm_play'); check('y de reproducir', await until(() => __tape.player.motion === 'play'))
  await page.keyboard.press('5'); await calm(); await wait(1.4); check('la tele se enciende al acercarse', await ev(() => __tape.tv.on))
  for (let i = 0; i < 6; i++) { await click('tv_ch', [0, 0, 0.1]); await wait(1.3); await shot(page, 'e2e-canal' + (await ev(() => __tape.tv.channel))) }
  check('mando de canales', (await ev(() => __tape.tv.channel)) === 0)
  await page.keyboard.press('1'); await calm(); await click('manual'); check('el manual se abre', await until(() => __tape.manual.on)); await page.keyboard.press('Escape'); check('y se cierra con Esc', !(await ev(() => __tape.manual.on)))
  const l0 = await ev(() => __tape.lib.settings.value.lamp); await click('lamp', [0, 0, 0]).catch(() => {}); await ev((v) => { if (__tape.lib.settings.value.lamp === v) __tape.set({ lamp: !v }) }, l0); await wait(1.2); await shot(page, 'e2e-sinflexo')
})

await sec('persistencia', async () => {
  const before = await ev(() => { const { player: p, lib: l } = __tape; p.stop(); __tape.house.keep('W'); l.set({ wall: '#59623f' }); return { id: p.bays.W.tape?.id, pos: p.bays.W.pos, mix: l.mixtapes[0]?.title, looks: l.tapes.filter((t) => l.customized(t)).length } })
  await wait(1.2); await app.close()
  ;({ app, page } = await launch({ TAPE_DATA: profile })); page.on('pageerror', (e) => errors.push(e.message)); await wait(1)
  const after = await page.evaluate((id) => { const { lib: l } = __tape; return { wound: l.state(id)?.wound?.pos, wall: l.settings.value.wall, mix: l.mixtapes[0]?.title, looks: l.tapes.filter((t) => l.customized(t)).length, n: l.albums.length } }, before.id)
  check('la cinta recuerda por dónde iba', before.pos > 0 && Math.abs(after.wound - before.pos) < 0.5, `${after.wound} s`)
  check('pintura, mixtape y decoración siguen', after.wall === '#59623f' && after.mix === before.mix && after.looks === before.looks && after.looks > 0, after)
})

check('sin errores de página', errors.length === 0, errors.slice(0, 4).join(' | '))
await app.close()
console.log(bad ? `\n${bad} comprobaciones fallidas` : '\nTodo en orden')
process.exit(bad ? 1 : 0)
