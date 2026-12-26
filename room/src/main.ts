import './style.css'
import { Engine } from './audio/engine'
import { Bench } from './bench/bench'
import { Body } from './core/body'
import { Hands } from './core/hands'
import { clamp, damp, ticker } from './core/motion'
import { api, Library } from './data/library'
import { loadFonts } from './fonts'
import { Hifi } from './hifi/hifi'
import { Player } from './hifi/player'
import { Walkman } from './hifi/walkman'
import { House } from './house'
import { Shelf } from './shelf/shelf'
import { loadTapeModel } from './tape/object'
import { CHANNELS, Television } from './tv/tv'
import { Craft } from './ui/craft'
import { cap, forgive, h } from './ui/dom'
import { Hud } from './ui/hud'
import { plural, setLang, t } from './ui/i18n'
import { keyboard } from './ui/keys'
import { Manual } from './ui/manual'
import { Mixer, pickLength } from './ui/mixer'
import { Air } from './world/air'
import { Fixtures } from './world/fixtures'
import { Lighting } from './world/lighting'
import { wallColor } from './world/materials'
import { Room } from './world/room'
import { Stage, type Quality } from './world/stage'
import { pending } from './world/textures'
import { VIEWS } from './world/views'
import { Window } from './world/window'

async function boot() {
  const lib = new Library(), still = matchMedia('(prefers-reduced-motion: reduce)')
  document.documentElement.dataset.platform = api().platform
  const [room, light, model] = await Promise.all([Room.load(), fetch('models/light.json').then((r) => r.json()), loadTapeModel(), loadFonts(), lib.load()])
  const set = lib.set.bind(lib), cfg = () => lib.settings.value
  setLang(cfg().lang)

  const lighting = new Lighting(light), canvasEl = document.querySelector<HTMLCanvasElement>('#room')!, ui = document.querySelector<HTMLElement>('#ui')!
  const stage = new Stage(canvasEl, lighting), win = new Window(lighting), air = new Air(lighting), hands = new Hands(canvasEl, stage.rig.camera)
  const engine = new Engine()
  await engine.start()
  const player = new Player(engine, cfg), shelf = new Shelf(model.case, t)
  shelf.lookOf = (x) => lib.lookOf(x)
  const walkman = new Walkman(room, player, engine, stage.rig)
  const hifi: Hifi = new Hifi(room, player, engine, lighting, cfg, {
    door: (id) => house.door(id), loose: () => house.loose, give: () => house.give(), tune: (k, x, y) => hud.tune(k, x, y), set,
    key: (id, k, phase) => {
      if (!hifi.power.target) hifi.setPower(true)
      if (phase === 'hold' && player.motion === 'play' && player.active === id && (k === 'ff' || k === 'rew')) { player.wind(k === 'ff' ? 1 : -1, id, true); return }
      if (k === 'ff' || k === 'rew') { if (phase === 'up') { if (player.motion === 'cue' || player.motion === 'review') player.releaseCue(); else house.press(id, k) } return }
      if (phase !== 'down') return
      if (k === 'rec') return record()
      house.press(id, k)
    }
  })
  const tv = new Television(room, engine, player, lighting, cfg), fixtures = new Fixtures(room, lighting, win, cfg, model.case)
  stage.scene.add(room.root, win.group, air.group, shelf.group, walkman.root)
  const house: House = new House(stage, lib, shelf, player, hifi, walkman, engine, hands)
  const bench = new Bench(house, room)
  house.bench = bench
  walkman.loose = () => house.loose
  walkman.give = () => house.give('W')

  // ————— añadir música —————
  let scanning = false
  const music = async (paths?: string[]) => {
    fixtures.lidOpen = true
    engine.foley.play('paper', 0.8, 0.7)
    const s = await (paths ? api().addPaths(paths) : api().addFolders()).catch((e) => { house.emit('toast', `${t('toast.nodisk')}: ${e.message}`, 'warn'); return null })
    fixtures.lidOpen = false
    if (s) { arrive(s); house.go('shelf') }
  }
  const arrive = (s: Parameters<Library['take']>[0]) => {
    const news = lib.take(s)
    for (const id of news) shelf.fresh.add(id)
    for (const i of house.items.values()) { const n = lib.get(i.obj.tape.id); if (n && n !== i.obj.tape) { i.obj.tape = n; player.refresh(n) } }
    return news.size
  }

  // ————— interfaz —————
  const manual = new Manual(lib, engine, house, () => void music()), mixer = new Mixer(lib, house), craft = new Craft(bench, lib, house)
  const decorate = () => { const i = house.hand; if (i && bench.item !== i) { mixer.close(); bench.open(i); craft.open() } }
  const editMix = (id: string) => { const go = () => { craft.close(); mixer.open(id) }; const i = house.items.get(id); if (i && bench.item !== i) bench.open(i); bench.see('all'); go() }
  const newMix = () => pickLength(async (l) => {
    if (!l) return
    const tape = lib.createMix(l, t('mix.untitled'))
    shelf.fresh.add(tape.id)
    house.go('bench')
    const i = await house.take(tape.id)
    if (i) { await ticker.wait(0.5); editMix(tape.id) }
  })
  const leave = async () => { mixer.close(); craft.close(); await bench.leave() }
  const hud = new Hud(house, lib, player, engine, { settings: () => manual.open(), editMix, decorate, newMix, addMusic: () => void music(), record: () => record(), tv: (d) => { tv.tune(tv.channel + d); set({ channel: tv.channel }) }, zoom: () => tv.onZoom?.(), channel: () => `${tv.channel + 1} · ${t('viz.' + CHANNELS[tv.channel])}` })
  ui.append(hud.root, craft.root, mixer.root, manual.root)
  forgive(ui)
  mixer.onDecor = () => { mixer.close(); craft.open(); bench.see('card') }
  mixer.onClose = craft.onClose = () => void leave()
  craft.onSongs = () => { const i = bench.item; if (i) { craft.close(); bench.see('all'); mixer.open(i.obj.tape.id) } }
  house.place.on((p) => { if (p !== 'bench') { mixer.close(); craft.close() } if (p === 'tv') tv.turn(true); zoomed = false; hud.sync() })

  // ————— grabar —————
  const record = () => {
    if (player.rec) return player.stop()
    const r = player.startRecording(hifi.fast)
    if (r === 'ok') { engine.foley.play('solenoid'); return }
    engine.foley.play('lever', 0.7, 0.8)
    house.emit('toast', t('toast.' + r), 'warn')
  }
  player.append = async (tape, side, track) => { const n = lib.editMix(tape.id, (m) => { m[side].push(track.id) })!; const i = house.items.get(tape.id); if (i) void i.obj.retape(n); shelf.refresh(tape.id); return n }
  player.on('recorded', (_t, side, tr) => { hud.toast(`${t('toast.rec')} · ${t('side')} ${side.toUpperCase()}: ${tr.title}`); hifi.vfd.say(`${t('toast.rec')}: ${tr.title}`) })
  player.on('recstop', (w) => { if (w === 'user') hud.toast(t('toast.reccut')); else hud.toast(t(w === 'full' ? 'toast.full' : 'toast.recend'), w === 'full' ? 'warn' : 'info'); house.keep('B') })
  player.on('flipme', () => { hud.toast(t('toast.flip')); engine.foley.play('solenoid') })
  player.on('finished', () => { hud.toast(t('toast.end')); engine.foley.play('solenoid') })
  player.on('reverse', () => engine.foley.play('latch'))
  player.on('trouble', (tr, m) => { console.warn(tr.title, m); hud.toast(`${t(tr.missing ? 'toast.missing' : 'toast.trouble')}: ${tr.title}`, 'warn') })

  // ————— gestos —————
  const place = () => house.place.value, go = house.go.bind(house)
  house.bind()
  hifi.bind(hands, place, go, engine.foley, t)
  walkman.bind(hands, place, go, engine.foley, t, (k, phase) => {
    if (phase !== 'down') return
    house.press('W', k)
  })
  tv.bind(hands, place, go, t, set)
  bench.bind(hands, t)
  fixtures.bind(hands, place, engine.foley, t, { set, addMusic: () => void music(), manual: () => manual.open(), blank: newMix, go, busy: () => !!house.hand })
  let zoomed = false
  tv.onZoom = () => { zoomed = !zoomed; stage.rig.go(zoomed ? { ...VIEWS.tv, pos: [4.39, 1.9, 3.75], to: [4.39, 1.9, 0.3], fov: 33, sway: 0.02, blur: 0, fit: 0 } : VIEWS.tv) }
  keyboard({
    house, lib, player, decorate, search: (q, f) => hud.search(q, f), say: (s) => hud.say(s), overlay: (e) => manual.key(e),
    undo: (redo) => (mixer.on ? mixer.undo(redo) : bench.active ? ((redo ? bench.redo() : bench.undo()), true) : false),
    escape: () => { if (bench.active) { if (bench.focus.value !== 'all' && craft.on) bench.see('all'); else void leave(); return true } if (zoomed) { tv.onZoom!(); return true } return false }
  })

  // ————— ajustes en vivo —————
  let was: Partial<typeof lib.settings.value> = {}
  const arrange = (keep = true) => { const v = lib.view(); shelf.arrange(v.tapes, v.marks, keep) }
  const apply = () => {
    const s = cfg(), diff = <K extends keyof typeof s>(...k: K[]) => k.some((x) => was[x] !== s[x])
    if (diff('volume')) engine.setVolume(s.volume)
    if (diff('balance')) engine.setBalance(s.balance)
    if (diff('bass', 'treble')) engine.setTone(s.bass, s.treble)
    if (diff('tapeSound', 'tapeType', 'hiss', 'wow', 'saturation')) engine.setTape(s.tapeSound, s.tapeType, s.hiss, s.wow, s.saturation)
    if (diff('foley')) engine.foley.out.gain.value = s.foley ** 1.5
    if (diff('ambience', 'ambienceVolume')) { engine.ambience.set(s.ambience, s.ambienceVolume); air.rain = s.ambience === 'rain' ? 1 : 0 }
    if (diff('output')) void engine.setOutput(s.output).then((ok) => { if (!ok && s.output !== 'default') { set({ output: 'default' }); hud.toast(t('toast.output'), 'warn') } })
    if (diff('wall')) { wallColor.set(s.wall); lighting.version++ }
    if (diff('gear')) { hifi.finish(); lighting.version++ }
    if (diff('quality')) { stage.setQuality(s.quality === 'auto' ? 'high' : s.quality); governor.auto = s.quality === 'auto' }
    if (diff('reducedMotion')) motion()
    if (diff('bigText')) document.body.classList.toggle('big', s.bigText)
    if (diff('channel')) tv.tune(s.channel, true)
    if (diff('raise')) win.raise = s.raise
    if (diff('sort')) arrange(false)
    if (diff('lang')) { setLang(s.lang); if (was.lang) { hud.build(); shelf.refreshAll() } }
    was = { ...s }
  }
  const motion = () => { const m = cfg().reducedMotion, on = m === 'on' || (m === 'auto' && still.matches); stage.rig.reduced = Body.brisk = on; document.body.classList.toggle('still', on) }
  still.addEventListener('change', motion)

  // baja la calidad solo si de verdad cuesta mantener el ritmo
  const governor = { auto: true, slow: 0, t: 0 }
  lib.settings.on(apply)
  lib.query.on(() => { arrange(false); if (lib.query.value && shelf.list[0]) shelf.hover = shelf.list[0].id })
  lib.filter.on(() => arrange(false))
  lib.changed.on(() => arrange())
  apply()
  arrange(false)
  shelf.onTick = () => engine.foley.play('tick', 0.25, 0.8)

  api().onScan((p) => {
    scanning = p.phase === 'walk' || p.phase === 'read'
    if (scanning) { if (p.added || p.phase === 'walk' && !lib.albums.length) hud.progress(p.phase === 'walk' ? `${t('scan.walk')}  ${p.total}` : `${t('scan.read')}  ${p.done}/${p.total}`, p.total && p.phase === 'read' ? p.done / p.total : 0, () => void api().cancelScan()) }
    else { hud.progress(null); if (p.added) hud.toast(t(p.phase === 'cancelled' ? 'scan.cancelled' : 'scan.done')) }
  })
  api().onLibrary((s) => { const n = arrive(s); if (n && !scanning) hud.toast(plural(n, 'tape', 'tapes')) })
  api().onWindow((w) => {
    document.body.classList.toggle('mini', w.mini)
    if (w.mini) { stage.rig.go(player.active === 'W' ? VIEWS.deck : player.active === 'B' ? { pos: [-1.22, 2.55, 3.6], to: [-1.22, 2.42, 0.3], fov: 26, sway: 0.05, blur: 0.1 } : { pos: [-3.98, 2.55, 3.6], to: [-3.98, 2.42, 0.3], fov: 26, sway: 0.05, blur: 0.1 }); hands.enabled = false } else if (!hands.enabled) { hands.enabled = true; house.go(place() === 'room' ? 'deck' : place()) }
  })

  // soltar carpetas en cualquier parte
  addEventListener('dragover', (e) => { if (e.dataTransfer?.types.includes('Files')) { e.preventDefault(); document.body.classList.add('dropping'); fixtures.lidOpen = true } })
  addEventListener('dragleave', (e) => { if (!e.relatedTarget) { document.body.classList.remove('dropping'); fixtures.lidOpen = false } })
  addEventListener('drop', (e) => { const f = [...(e.dataTransfer?.files ?? [])]; if (!f.length) return; e.preventDefault(); document.body.classList.remove('dropping'); fixtures.lidOpen = false; void music(f.map((x) => api().pathFor(x))) })

  // teclas multimedia del sistema
  const ms = navigator.mediaSession
  ms.setActionHandler('play', () => player.toggle()); ms.setActionHandler('pause', () => player.toggle()); ms.setActionHandler('nexttrack', () => player.next()); ms.setActionHandler('previoustrack', () => player.prev()); ms.setActionHandler('stop', () => player.stop())
  player.on('track', (c) => { if (c && player.tape) { void nowOnSystem(c.track.title, c.track.artist, player.tape.title, player.tape.album?.art) } })
  // el sistema no entiende tape://, así que la portada viaja como blob
  let shownArt = '', artUrl = ''
  const nowOnSystem = async (title: string, artist: string, album: string, art?: string) => {
    if ((art ?? '') !== shownArt) { shownArt = art ?? ''; if (artUrl) URL.revokeObjectURL(artUrl); artUrl = ''; if (art) { const b = await fetch(`${art}?s=512`).then((r) => r.blob()).catch(() => null); if (b && shownArt === art) artUrl = URL.createObjectURL(b) } }
    ms.metadata = new MediaMetadata({ title, artist, album, artwork: artUrl ? [{ src: artUrl, sizes: '512x512' }] : [] })
  }
  player.on('change', () => { ms.playbackState = player.playing ? 'playing' : player.motion === 'pause' ? 'paused' : 'none' })
  addEventListener('beforeunload', () => { for (const id of ['A', 'B', 'W'] as const) house.keep(id); lib.flush() })
  addEventListener('pointerdown', () => void engine.ctx.resume(), { once: true })

  // ————— primer día —————
  if (!cfg().welcomed) {
    const hello = h('div', { class: 'hello shell', 'data-snap': '' }, h('p', null, t('hello.1')), h('p', null, t('hello.2')), h('div', null, cap(t('hello.go'), () => { bye(); house.go('shelf'); const w = lib.tapes.find((x) => x.album?.id === 'welcome'); if (w) setTimeout(() => void house.take(w.id), 1300) }, { tone: 'orange' }), cap(t('hello.skip'), () => bye())))
    const bye = () => { hello.remove(); set({ welcomed: true }) }
    hud.root.append(hello)
    house.place.on(bye)
  }

  await Promise.all(pending)
  stage.hideFromEnv.push(shelf.group, walkman.root, air.group)
  house.go('room', true)
  const fit = () => stage.resize(innerWidth, innerHeight)
  addEventListener('resize', fit)
  fit()
  fixtures.update(0); lighting.update(0); win.update(0, 0); air.update(0, 0, stage.height); stage.rig.update(0, 0, innerWidth / innerHeight)
  await stage.warm()
  addEventListener('pointermove', (e) => { stage.rig.pointer((e.clientX / innerWidth) * 2 - 1, 1 - (e.clientY / innerHeight) * 2); engine.foley.pan = (e.clientX / innerWidth) * 2 - 1 })

  let last = performance.now(), motor = 0, skip = false
  const testing = !!navigator.webdriver
  const beat = (dt: number) => {
    ticker.tick(dt)
    player.update()
    fixtures.update(dt)
    lighting.update(dt)
    win.update(dt, ticker.time)
    air.update(dt, ticker.time, stage.height)
    shelf.update(dt)
    hifi.update(dt)
    walkman.update(dt, house.angles('W'))
    house.update(dt)
    bench.update(dt)
    hud.tick()
    const m = player.motion === 'stop' || player.motion === 'pause' ? 0 : player.motion === 'seek' ? 30 : Math.abs(engine.speed) || (player.motion === 'ff' || player.motion === 'rew' ? 25 : 1)
    motor += (m - motor) * damp(9, dt)
    engine.foley.setMotor(motor < 0.02 ? 0 : player.active === 'W' ? motor * 0.7 : motor)
  }
  const frame = (now: number) => {
    requestAnimationFrame(frame)
    const real = (now - last) / 1000, dt = clamp(real, 0, 0.05)
    last = now
    beat(dt)
    if (document.hidden) return
    // sin foco, a medio ritmo: hay quien la deja de fondo todo el día
    if (!document.hasFocus() && !testing && (skip = !skip)) return
    stage.rig.shift.target = document.body.classList.contains('mini') ? 0 : mixer.on ? 0.42 : craft.on && innerWidth > 1100 ? 0.14 : hud.listing && !house.hand ? clamp(400 / innerWidth - 0.2, 0, 0.36) : 0
    tv.update(dt, stage.gl, place() === 'tv')
    hands.update(stage.rig.travel > 0.01)
    stage.render(dt, ticker.time)
    if (governor.auto && document.hasFocus()) {
      governor.t += real; governor.slow += real > 0.0275 ? 1 : -0.35
      governor.slow = Math.max(0, governor.slow)
      if (governor.t > 6 && governor.slow > 150) { const next: Quality | null = stage.quality === 'high' ? 'medium' : stage.quality === 'medium' ? 'low' : null; governor.slow = 0; governor.t = 0; if (next) stage.setQuality(next) }
    }
  }
  requestAnimationFrame(frame)
  // minimizada no hay fotogramas, pero la cinta sigue corriendo y hay que darle la vuelta a tiempo
  setInterval(() => { const now = performance.now(); if (now - last > 400) { last = now; beat(0.05) } }, 200)
  canvasEl.classList.add('lit')
  document.querySelector('#boot')?.classList.add('done')
  Object.assign(window, { __tape: { stage, lighting, room, win, VIEWS, ticker, house, lib, shelf, player, hifi, tv, engine, bench, mixer, craft, manual, hud, walkman, hands, set } })
}

boot().catch((e) => { console.error(e); document.querySelector('#boot')?.remove(); document.querySelector('#ui')!.append(h('p', { style: 'position:absolute;inset:auto 0 45%;text-align:center;color:#efe6d2' }, `${e.message ?? e}`)) })
