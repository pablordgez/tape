/** Lo que flota sobre el cuarto: un juego de aparatitos de plástico, primos del Walkman. */
import type { Settings } from '@shared/types'
import type { Engine } from '../audio/engine'
import type { Library } from '../data/library'
import { api } from '../data/library'
import { level, type Knob } from '../hifi/hifi'
import type { Player } from '../hifi/player'
import type { House } from '../house'
import { mmss, sideSeconds, used, type Side } from '../tape/model'
import { ink } from '../tape/color'
import { printOf } from '../tape/images'
import { CARD, spine } from '../tape/print'
import type { Place } from '../world/views'
import { cap, fader, fill, h, icon, patch, pic } from './dom'
import { plural, t } from './i18n'

export interface HudActions { tv(d: number): void; zoom(): void; channel(): string; record(): void; settings(): void; editMix(id: string): void; decorate(): void; newMix(): void; addMusic(): void }

export class Hud {
  readonly root = h('div', { class: 'hud' })
  private nav = h('nav', { class: 'nav shell', 'data-snap': '' })
  private acts = h('div', { class: 'acts', role: 'toolbar', 'data-snap': '' })
  private now = h('section', { class: 'now shell', 'data-snap': '' })
  private hint = h('div', { class: 'hint', role: 'tooltip' })
  private toasts = h('div', { class: 'toasts' })
  private live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'status' })
  private find = h('div', { class: 'find shell', 'data-snap': '' })
  private input = h('input', { type: 'text', spellcheck: false, autocomplete: 'off', 'aria-label': t('search.ph') })
  private count = h('span', { class: 'count' })
  private list = h('section', { class: 'tracks inlay' })
  private scan = h('div', { class: 'scan shell' })
  private dial = h('div', { class: 'dial shell', role: 'group', 'data-snap': '' }); private knob: Knob | null = null
  private tools = h('div', { class: 'tools' })
  private bar = h('div', { class: 'np-bar' }, h('div', { class: 'groove' }, h('i')), h('b')); private drag = false
  private reels = [h('i'), h('i')]; private packs = [h('span'), h('span')]
  private time = h('span', { class: 'time' }); private title = h('span', { class: 'np-title' }); private by = h('span', { class: 'np-by' }); private strip = h('canvas', { width: 762, height: 95 })
  private playBtn = h('button', { class: 'cap orange np-play', onclick: () => this.toggle() })
  private shown = ''
  private listKey = ''

  constructor(private house: House, private lib: Library, private player: Player, engine: Engine, private act: HudActions) {
    this.build()
    house.place.on(() => this.sync())
    house.on('hand', () => this.sync())
    house.on('toast', (s, k) => this.toast(s, k))
    house.on('settle', () => this.sync())
    player.on('change', () => this.sync())
    player.on('track', (c) => { this.sync(); if (c) this.say(`${t('a11y.playing')}: ${c.track.title}, ${c.track.artist}`) })
    house.hands.hint.on((v) => {
      this.hint.classList.toggle('on', !!v && !this.knob)
      if (v) { this.hint.textContent = v.text; const r = Math.min(innerWidth - 20 - this.hint.offsetWidth, v.x + 16); this.hint.style.transform = `translate(${r}px, ${Math.min(innerHeight - 50, v.y + 20)}px)` }
    })
    lib.query.on(() => this.sync())
    lib.changed.on(() => { this.listKey = ''; this.shown = ''; this.sync() })
    lib.settings.on(() => { this.sync(); this.drawDial() })
    addEventListener('pointerdown', (e) => { if (!this.dial.contains(e.target as Node)) this.tune(null) }, true)
    addEventListener('keydown', (e) => { if (e.key === 'Escape' && this.knob) { e.stopPropagation(); this.tune(null) } }, true)
    house.place.on(() => this.tune(null))
    void engine
  }

  /** Reconstruye todo: al empezar y al cambiar de idioma. */
  build() {
    this.input.placeholder = t('search.ph')
    this.input.oninput = () => { this.lib.query.value = this.input.value }
    this.input.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Escape') { if (this.input.value) this.search(''); this.input.blur() }
      if (e.key === 'Enter' || e.key === 'ArrowDown') { this.input.blur(); const id = this.house.shelf.neighbor(null, 0, 0), first = this.lib.query.value ? this.house.shelf.list[0]?.id : id; if (first) this.house.shelf.hover = first }
    }
    const w = (name: string, pic: string, cls: string, f: () => void) => h('button', { class: cls, title: t('win.' + name), 'aria-label': t('win.' + name), onclick: f }, icon(pic, 19))
    const win = h('div', { class: 'win', 'data-snap': '' },
      w('settings', 'gear', 'gear', () => this.act.settings()), w('mini', 'mini', '', () => void api().window('mini')),
      w('min', 'min', 'os', () => void api().window('minimize')), w('max', 'max', 'os', () => void api().window('maximize')), w('close', 'close', 'os x', () => void api().window('close')))
    fill(this.find, h('label', { class: 'lcd search' }, icon('search', 20), this.input, this.count), this.tools)
    this.nav.setAttribute('aria-label', 'Tape')
    const key = (name: 'prev' | 'next', f: () => void) => h('button', { class: 'cap pearl', 'aria-label': t(name), title: t(name), onclick: f }, h('span', { class: 'face' }, icon(name, 22)))
    fill(this.now,
      h('button', { class: 'np-window', title: t('np.goto'), 'aria-label': t('np.goto'), onclick: () => this.house.go(this.player.active === 'W' ? 'walkman' : 'deck') }, this.strip, h('span', { class: 'np-reels' }, this.packs.map((p, n) => h('span', { class: 'reel' }, p, this.reels[n])))),
      h('div', { class: 'np-side' }, h('div', { class: 'lcd' }, this.title, this.by, this.time), h('div', { class: 'np-keys' }, key('prev', () => this.player.prev()), this.playBtn, key('next', () => this.player.next()))),
      this.bar)
    this.bar.onpointerdown = (e) => { if (e.button) return; this.drag = true; this.bar.setPointerCapture(e.pointerId); this.bar.classList.add('held'); this.slip(e) }
    this.bar.onpointermove = (e) => { if (this.drag) this.slip(e) }
    this.bar.onpointerup = (e) => { if (!this.drag) return; this.letGo(); this.scrub(this.slip(e)) }
    this.bar.onpointercancel = () => this.letGo()
    fill(this.root, h('div', { class: 'drag' }), win, this.find, this.list, this.now, h('div', { class: 'dock' }, this.acts, this.nav), this.dial, this.scan, this.toasts, this.hint, this.live)
    this.listKey = this.shown = ''
    this.sync()
  }

  search(q: string, focus = false) { this.input.value = q; this.lib.query.value = q; if (focus) { this.input.focus(); this.input.setSelectionRange(q.length, q.length) } }
  get listing() { return this.list.classList.contains('on') }
  get searching() { return document.activeElement === this.input }
  say(s: string) { this.live.textContent = ''; requestAnimationFrame(() => { this.live.textContent = s }) }
  toast(s: string, kind: 'info' | 'warn' = 'info') {
    const e = h('div', { class: `toast ${kind}` }, h('i'), h('span', null, s))
    this.toasts.append(e)
    while (this.toasts.children.length > 3) this.toasts.firstChild!.remove()
    setTimeout(() => { e.classList.add('off'); setTimeout(() => e.remove(), 400) }, kind === 'warn' ? 5200 : 3200)
    this.say(s)
  }
  progress(text: string | null, k = 0, cancel?: () => void) {
    this.scan.classList.toggle('on', !!text)
    if (text) patch(this.scan, h('span', { class: 'spool' }), h('div', null, h('span', null, text), h('div', { class: 'groove' }, h('i', { style: `width:${Math.round(k * 100)}%` }))), cancel ? cap(t('scan.cancel'), cancel, { class: 'small' }) : null)
  }
  private toggle() { const p = this.player; if (!p.tape) return; if (p.motion === 'stop') this.house.press(p.active!, 'play'); else p.toggle() }
  private letGo() { this.drag = false; this.bar.classList.remove('held') }
  private slip(e: PointerEvent) { const r = this.bar.getBoundingClientRect(), k = Math.max(0, Math.min(1, (e.clientX - r.left - 12) / (r.width - 24))); this.bar.style.setProperty('--p', k.toFixed(4)); return k }
  private scrub(k: number) { const p = this.player, c = p.current; if (c && !p.rec) p.seek(c.start + k * c.track.duration) }

  /** Panel de un mando del amplificador, para quien prefiera no girarlo. */
  tune(k: Knob | null, x = 0, y = 0) {
    this.knob = k
    this.dial.classList.toggle('on', !!k)
    if (k) this.hint.classList.remove('on')
    if (!k) return
    this.drawDial()
    const w = this.dial.offsetWidth, hh = this.dial.offsetHeight
    this.dial.style.left = `${Math.max(12, Math.min(innerWidth - w - 12, x - w / 2))}px`
    this.dial.style.top = `${Math.max(12, y - hh - 16)}px`
  }
  private drawDial() {
    const k = this.knob
    if (!k) return
    const v = this.lib.settings.value[k], vol = k === 'volume', lo = vol ? 0 : -1, step = vol ? 0.05 : 0.1
    const set = (n: number) => this.lib.set({ [k]: Math.max(lo, Math.min(1, Math.round(n * 100) / 100)) })
    const more = (d: 1 | -1) => cap(d > 0 ? '+' : '−', () => { this.house.foley.play('detent', 0.6); set(v + d * step) }, { class: 'round', aria: `${t('knob.' + k)} ${d > 0 ? '+' : '−'}` })
    this.dial.setAttribute('aria-label', t('knob.' + k))
    patch(this.dial, h('div', { class: 'lcd' }, h('span', null, t('knob.' + k)), h('b', null, level(k, v))), more(-1), fader({ min: String(lo), max: '1', step: vol ? '0.01' : '0.1', value: String(v), 'data-k': k, 'aria-label': t('knob.' + k), oninput: (e: Event) => set(Number((e.target as HTMLInputElement).value)) }), more(1))
  }

  // ————— según dónde estés y qué tengas en la mano —————
  sync() {
    const { house, player, lib } = this, place = house.place.value, i = house.hand, s = lib.settings.value
    const bench = place === 'bench' && !!house.bench?.active
    this.root.dataset.place = place
    this.root.classList.toggle('at-work', bench)
    const places: Place[] = ['room', 'shelf', 'deck', 'walkman', 'tv', 'bench']
    if (this.nav.dataset.k !== place + document.documentElement.lang) {
      this.nav.dataset.k = place + document.documentElement.lang
      patch(this.nav, places.map((p, n) => h('button', { class: `key ${p === place ? 'on' : ''}`, 'data-k': p, 'aria-current': p === place ? 'page' : undefined, title: String(n + 1), onclick: () => { if (house.place.value !== p) house.foley.play('keyDown', 0.45, 1.15); house.go(p) } }, h('span', { class: 'face' }, pic(p, 34), h('span', null, t('go.' + p))))))
    }
    // acciones
    const A: (HTMLElement | null)[] = []
    const b = (label: string, key: string, f: () => void, main = false) => cap(label, f, { tone: main ? 'orange' : 'pearl', key })
    if (i && !bench) {
      if (i.reelAt === 'case') {
        A.push(b(t('act.play'), '↵', () => void house.playNow(i.obj.tape.id, place === 'walkman' ? 'W' : 'A'), true))
        A.push(b(t(i.obj.open ? 'act.out' : 'act.open'), 'O', () => (i.obj.open ? void house.takeOut(i) : house.toggleCase(i))))
        if (i.obj.tape.kind === 'mix') { A.push(b(t('act.edit'), '', () => this.act.editMix(i.obj.tape.id))); A.push(b(t('act.toB'), '', () => { house.go('deck'); void house.insert(i, 'B') })) }
        A.push(b(t('act.bench'), 'D', () => this.act.decorate()))
        A.push(b(t('act.back'), 'Esc', () => void house.putAway(i)))
      } else if (i.reelAt === 'hand') {
        A.push(b(t(place === 'walkman' ? 'act.walkman' : 'act.deck'), '↵', () => void house.insert(i, place === 'walkman' ? 'W' : 'A'), true))
        A.push(b(t('act.flip'), 'F', () => void house.flip()))
        A.push(b(t('act.incase'), '', () => void house.intoCase(i)))
        A.push(b(t('act.back'), 'Esc', () => void house.putAway(i)))
      }
    } else if (place === 'deck' || place === 'walkman') {
      for (const id of place === 'walkman' ? (['W'] as const) : (['A', 'B'] as const)) {
        const bay = player.bays[id], it = house.inBay(id)
        if (!bay.tape || !it || house.busy(id)) continue
        const tag = place === 'walkman' || !(player.bays.A.tape && player.bays.B.tape) ? '' : ` · ${id}`
        if (bay.open) { A.push(b(t('act.out') + tag, '', () => void house.takeFrom(id), true)); A.push(b(t('act.shelfit') + tag, '', () => void house.putAway(it))) }
        else if (player.active === id) A.push(b(t('act.flip') + tag, 'F', () => void house.flip(id)))
      }
      if (place === 'deck' && player.rec) A.push(b(t('key.stop'), '', () => player.stop(), true))
      else if (place === 'deck' && player.bays.A.tape && player.bays.B.tape?.kind === 'mix' && !player.bays.A.open && !player.bays.B.open) A.push(b(t('act.record'), '', () => this.act.record(), true))
    } else if (place === 'tv') A.push(cap(icon('left', 22), () => this.act.tv(-1), { k: 'ch-', class: 'round', aria: t('prev') }), h('div', { class: 'lcd channel', 'data-k': 'ch' }, this.act.channel()), cap(icon('right', 22), () => this.act.tv(1), { k: 'ch+', class: 'round', aria: t('next') }), b(t('act.zoom'), '', () => this.act.zoom()))
    else if (place === 'bench' && !bench) A.push(b(t('mix.new'), '', () => this.act.newMix(), true))
    else if (place === 'room' && !lib.albums.length) A.push(b(t('man.add'), '', () => this.act.addMusic(), true))
    patch(this.acts, A)

    // buscador y orden
    this.find.classList.toggle('on', place === 'shelf' && !i)
    if (place === 'shelf') {
      const n = house.shelf.list.length
      this.count.textContent = lib.query.value && !n ? t('search.none') : plural(n, 'tape', 'tapes')
      const seg = <T extends string>(vals: readonly T[], cur: T, label: (v: T) => string, set: (v: T) => void) => h('div', { class: 'seg', role: 'group' }, vals.map((v) => h('button', { class: v === cur ? 'on' : '', 'aria-pressed': String(v === cur), onclick: () => { house.foley.play('lever', 0.5); set(v) } }, label(v))))
      patch(this.tools, seg(['all', 'albums', 'mixes'] as const, lib.filter.value, (v) => t('filter.' + v), (v) => { lib.filter.value = v; this.sync() }), seg(['artist', 'title', 'year', 'added', 'color'] as const, s.sort, (v) => t('sort.' + v), (v) => lib.set({ sort: v as Settings['sort'] })))
    }
    this.tracks(bench)
    this.nowPlaying()
  }

  /** Lista de canciones de lo que hay en la mano. Tocar una es bobinar hasta ella. */
  private tracks(bench: boolean) {
    const i = this.house.hand, p = this.player, inDeck = !i && (this.house.place.value === 'deck' || this.house.place.value === 'walkman') ? p.tape : null
    const tape = i && !bench && i.reelAt === 'case' ? i.obj.tape : inDeck
    this.list.classList.toggle('on', !!tape)
    if (!tape) { this.listKey = ''; return }
    const [paper] = this.lib.lookOf(tape).colors
    const key = `${tape.id}|${inDeck ? p.current?.track.id : ''}|${tape.sides.a.length + tape.sides.b.length}|${p.bay?.side}|${paper}`
    if (key === this.listKey) return
    this.listKey = key
    const side = (s: Side) => tape.sides[s].length ? [
      h('h3', null, h('b', null, s.toUpperCase()), `${t('side')} ${s.toUpperCase()}`, h('small', null, `${mmss(used(tape.sides[s]))} / ${tape.length / 2} ${t('min')}`)),
      h('ol', null, tape.sides[s].map((c, n) => h('li', { 'data-k': s + n + c.track.id, class: `${c.track.missing ? 'gone' : ''} ${inDeck && p.current === c ? 'on' : ''}` }, h('button', { title: c.track.missing ? t('toast.missing') : '', onclick: () => void this.cue(tape.id, s, n) }, h('i', null, String(n + 1)), h('span', null, c.track.title), tape.kind === 'mix' || c.track.artist !== tape.artist ? h('em', null, c.track.artist) : null, h('time', null, mmss(c.track.duration))))))
    ] : null
    this.list.setAttribute('style', `--c:${paper};--ink-c:${ink(paper, [])}`)
    patch(this.list, h('header', null, h('h2', null, tape.title), h('p', null, [tape.artist, tape.year].filter(Boolean).join(' · ') || t('filter.mixes')), h('p', { class: 'meta' }, `C-${tape.length} · ${tape.catalog}${tape.vols > 1 ? ` · ${tape.vol}/${tape.vols}` : ''}`)), h('div', { class: 'scroll', 'data-k': tape.id, 'data-snap': '' }, side('a'), side('b')))
  }
  private cue(id: string, side: Side, n: number) { return this.house.playNow(id, undefined, { side, n }) }

  private nowPlaying() {
    const p = this.player, tape = p.tape
    this.now.classList.toggle('on', !!tape && !(this.house.place.value === 'bench' && this.house.bench?.active))
    if (!tape) { this.shown = ''; return }
    const c = p.rec?.cut ?? p.current
    this.title.textContent = c ? c.track.title : tape.title
    this.by.textContent = (c?.track.artist ?? tape.artist) || ' '
    const on = p.motion !== 'stop' && p.motion !== 'pause'
    patch(this.playBtn, h('span', { class: 'face' }, icon(on ? 'pause' : 'play', 26)))
    this.playBtn.setAttribute('aria-label', t(on ? 'key.pause' : 'key.play'))
    if (this.shown !== tape.id) {
      this.shown = tape.id
      const id = tape.id
      void printOf(tape, this.lib.lookOf(tape), 192, t).then((q) => { if (this.shown !== id) return; const g = this.strip.getContext('2d')!; g.setTransform(762 / CARD.h, 0, 0, 95 / CARD.spine, 0, 0); spine(g, q) })
    }
  }

  tick() {
    const p = this.player, b = p.bay
    if (!b?.tape || !this.now.classList.contains('on')) return
    const c = p.rec?.cut ?? p.current, L = sideSeconds(b.tape.length)
    const k = c ? (b.pos - c.start) / Math.max(1, c.track.duration) : b.pos / L
    if (!this.drag) this.bar.style.setProperty('--p', Math.max(0, Math.min(1, k)).toFixed(4))
    // los carretes engordan y adelgazan con la cinta que queda
    const f = b.side === 'a' ? b.pos / L : 1 - b.pos / L
    ;[1 - f, f].forEach((x, n) => { this.packs[n].style.transform = `scale(${(0.44 + 0.56 * Math.sqrt(Math.max(0, x))).toFixed(3)})`; this.reels[n].style.transform = `rotate(${(((b.side === 'a' ? -1 : 1) * b.pos * 150) % 360).toFixed(1)}deg)` })
    const s = c ? `${mmss(b.pos - c.start)} / ${mmss(c.track.duration)}` : `${t('side')} ${b.side.toUpperCase()}`
    if (this.time.textContent !== s) this.time.textContent = s
  }
}
