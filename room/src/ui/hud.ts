/** Lo que flota sobre el cuarto. Poco, y siempre como etiqueta rotulada o papel impreso. */
import type { Settings } from '@shared/types'
import type { Engine } from '../audio/engine'
import type { Library } from '../data/library'
import { api } from '../data/library'
import type { Player } from '../hifi/player'
import type { House } from '../house'
import { mmss, sideSeconds, used, type Side } from '../tape/model'
import { printOf } from '../tape/images'
import { CARD, spine } from '../tape/print'
import type { Place } from '../world/views'
import { fill, h, icon } from './dom'
import { plural, t } from './i18n'

export interface HudActions { tv(d: number): void; zoom(): void; channel(): string; record(): void; settings(): void; editMix(id: string): void; decorate(): void; newMix(): void; addMusic(): void }

export class Hud {
  readonly root = h('div', { class: 'hud' })
  private nav = h('nav', { class: 'nav' })
  private acts = h('div', { class: 'acts', role: 'toolbar' })
  private now = h('section', { class: 'now' })
  private hint = h('div', { class: 'hint', role: 'tooltip' })
  private toasts = h('div', { class: 'toasts' })
  private live = h('div', { class: 'sr', 'aria-live': 'polite', role: 'status' })
  private find = h('div', { class: 'find' })
  private input = h('input', { type: 'text', spellcheck: false, autocomplete: 'off', 'aria-label': t('search.ph') })
  private count = h('span', { class: 'count' })
  private list = h('section', { class: 'tracks paper' })
  private scan = h('div', { class: 'scan' })
  private bar = h('i'); private time = h('span', { class: 'time' }); private title = h('span', { class: 'np-title' }); private strip = h('canvas', { width: 762, height: 95 })
  private playBtn = h('button', { class: 'np-btn', onclick: () => this.toggle() })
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
      this.hint.classList.toggle('on', !!v)
      if (v) { this.hint.textContent = v.text; const r = Math.min(innerWidth - 20 - this.hint.offsetWidth, v.x + 16); this.hint.style.transform = `translate(${r}px, ${Math.min(innerHeight - 50, v.y + 20)}px)` }
    })
    lib.query.on(() => this.sync())
    lib.changed.on(() => { this.listKey = ''; this.shown = ''; this.sync() })
    lib.settings.on(() => this.sync())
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
    const win = h('div', { class: 'win' },
      h('button', { title: t('win.settings'), 'aria-label': t('win.settings'), onclick: () => this.act.settings() }, icon('gear', 17)),
      h('button', { title: t('win.mini'), 'aria-label': t('win.mini'), onclick: () => void api().window('mini') }, icon('mini', 17)),
      h('button', { title: t('win.min'), 'aria-label': t('win.min'), class: 'os', onclick: () => void api().window('minimize') }, icon('min', 16)),
      h('button', { title: t('win.max'), 'aria-label': t('win.max'), class: 'os', onclick: () => void api().window('maximize') }, icon('max', 14)),
      h('button', { title: t('win.close'), 'aria-label': t('win.close'), class: 'os x', onclick: () => void api().window('close') }, icon('close', 16)))
    fill(this.find, h('label', { class: 'dymo ink search' }, icon('search', 16), this.input, this.count))
    this.nav.setAttribute('aria-label', 'Tape')
    fill(this.now,
      h('button', { class: 'np-spine', title: t('np.goto'), 'aria-label': t('np.goto'), onclick: () => this.house.go(this.player.active === 'W' ? 'walkman' : 'deck') }, this.strip),
      h('div', { class: 'np-line' }, this.title, this.time), h('div', { class: 'np-bar', onclick: (e: MouseEvent) => this.scrub(e) }, this.bar),
      h('div', { class: 'np-keys' }, h('button', { class: 'np-btn', 'aria-label': t('prev'), title: t('prev'), onclick: () => this.player.prev() }, icon('prev', 18)), this.playBtn, h('button', { class: 'np-btn', 'aria-label': t('next'), title: t('next'), onclick: () => this.player.next() }, icon('next', 18))))
    fill(this.root, h('div', { class: 'drag' }), win, this.find, this.list, this.now, h('div', { class: 'dock' }, this.acts, this.nav), this.scan, this.toasts, this.hint, this.live)
    this.listKey = this.shown = ''
    this.sync()
  }

  search(q: string, focus = false) { this.input.value = q; this.lib.query.value = q; if (focus) { this.input.focus(); this.input.setSelectionRange(q.length, q.length) } }
  get listing() { return this.list.classList.contains('on') }
  get searching() { return document.activeElement === this.input }
  say(s: string) { this.live.textContent = ''; requestAnimationFrame(() => { this.live.textContent = s }) }
  toast(s: string, kind: 'info' | 'warn' = 'info') {
    const e = h('div', { class: `dymo ${kind === 'warn' ? 'red' : 'black'}` }, s)
    this.toasts.append(e)
    while (this.toasts.children.length > 3) this.toasts.firstChild!.remove()
    setTimeout(() => { e.classList.add('off'); setTimeout(() => e.remove(), 400) }, kind === 'warn' ? 5200 : 3200)
    this.say(s)
  }
  progress(text: string | null, k = 0, cancel?: () => void) {
    this.scan.classList.toggle('on', !!text)
    if (text) fill(this.scan, h('span', null, text), h('div', { class: 'tapebar' }, h('i', { style: `width:${Math.round(k * 100)}%` })), cancel ? h('button', { onclick: cancel }, t('scan.cancel')) : null)
  }
  private toggle() { const p = this.player; if (!p.tape) return; if (p.motion === 'stop') this.house.press(p.active!, 'play'); else p.toggle() }
  private scrub(e: MouseEvent) { const p = this.player, c = p.current; if (!c || p.rec) return; const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); p.seek(c.start + ((e.clientX - r.left) / r.width) * c.track.duration) }

  // ————— según dónde estés y qué tengas en la mano —————
  sync() {
    const { house, player, lib } = this, place = house.place.value, i = house.hand, s = lib.settings.value
    const bench = place === 'bench' && !!house.bench?.active
    this.root.dataset.place = place
    this.root.classList.toggle('at-work', bench)
    const places: Place[] = ['room', 'shelf', 'deck', 'walkman', 'tv', 'bench']
    if (this.nav.dataset.k !== place + document.documentElement.lang) {
      this.nav.dataset.k = place + document.documentElement.lang
      fill(this.nav, places.map((p, n) => h('button', { class: `dymo ${p === place ? 'orange' : 'black'}`, 'aria-current': p === place ? 'page' : undefined, title: String(n + 1), onclick: () => house.go(p) }, t('go.' + p))))
    }
    // acciones
    const A: (HTMLElement | null)[] = []
    const b = (label: string, key: string, f: () => void, main = false) => h('button', { class: `dymo big ${main ? 'orange' : 'cream'}`, onclick: f }, label, key ? h('kbd', null, key) : null)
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
        if (!bay.tape || !it) continue
        const tag = place === 'walkman' || !(player.bays.A.tape && player.bays.B.tape) ? '' : ` · ${id}`
        if (bay.open) { A.push(b(t('act.out') + tag, '', () => void house.takeFrom(id), true)); A.push(b(t('act.shelfit') + tag, '', () => void house.putAway(it))) }
        else if (player.active === id) A.push(b(t('act.flip') + tag, 'F', () => void house.flip(id)))
      }
      if (place === 'deck' && player.rec) A.push(b(t('key.stop'), '', () => player.stop(), true))
      else if (place === 'deck' && player.bays.A.tape && player.bays.B.tape?.kind === 'mix' && !player.bays.A.open && !player.bays.B.open) A.push(b(t('act.record'), '', () => this.act.record(), true))
    } else if (place === 'tv') A.push(b('‹', '', () => this.act.tv(-1)), b(this.act.channel(), '', () => this.act.tv(1)), b('›', '', () => this.act.tv(1)), b(t('act.zoom'), '', () => this.act.zoom()))
    else if (place === 'bench' && !bench) A.push(b(t('mix.new'), '', () => this.act.newMix(), true))
    else if (place === 'room' && !lib.albums.length) A.push(b(t('man.add'), '', () => this.act.addMusic(), true))
    fill(this.acts, A)

    // buscador y orden
    this.find.classList.toggle('on', place === 'shelf' && !i)
    if (place === 'shelf') {
      const n = house.shelf.list.length
      this.count.textContent = lib.query.value && !n ? t('search.none') : plural(n, 'tape', 'tapes')
      const seg = <T extends string>(vals: readonly T[], cur: T, label: (v: T) => string, set: (v: T) => void) => h('div', { class: 'seg', role: 'group' }, vals.map((v) => h('button', { class: v === cur ? 'on' : '', 'aria-pressed': String(v === cur), onclick: () => set(v) }, label(v))))
      const old = this.find.querySelector('.tools')
      old?.remove()
      this.find.append(h('div', { class: 'tools' }, seg(['all', 'albums', 'mixes'] as const, lib.filter.value, (v) => t('filter.' + v), (v) => { lib.filter.value = v; this.sync() }), seg(['artist', 'title', 'year', 'added', 'color'] as const, s.sort, (v) => t('sort.' + v), (v) => lib.set({ sort: v as Settings['sort'] }))))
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
    const key = `${tape.id}|${inDeck ? p.current?.track.id : ''}|${tape.sides.a.length + tape.sides.b.length}|${p.bay?.side}`
    if (key === this.listKey) return
    this.listKey = key
    const side = (s: Side) => tape.sides[s].length ? [
      h('h3', null, `${t('side')} ${s.toUpperCase()}`, h('small', null, `${mmss(used(tape.sides[s]))} / ${tape.length / 2} ${t('min')}`)),
      h('ol', null, tape.sides[s].map((c, n) => h('li', { class: `${c.track.missing ? 'gone' : ''} ${inDeck && p.current === c ? 'on' : ''}` }, h('button', { title: c.track.missing ? t('toast.missing') : '', onclick: () => void this.cue(tape.id, s, n) }, h('span', null, c.track.title), tape.kind === 'mix' || c.track.artist !== tape.artist ? h('em', null, c.track.artist) : null, h('time', null, mmss(c.track.duration))))))
    ] : null
    fill(this.list, h('header', null, h('h2', null, tape.title), h('p', null, [tape.artist, tape.year].filter(Boolean).join(' · ') || t('filter.mixes')), h('p', { class: 'meta' }, `C-${tape.length} · ${tape.catalog}${tape.vols > 1 ? ` · ${tape.vol}/${tape.vols}` : ''}`)), h('div', { class: 'scroll' }, side('a'), side('b')))
  }
  private async cue(id: string, side: Side, n: number) {
    const { house, player } = this
    const bay = () => (['A', 'B', 'W'] as const).find((k) => player.bays[k].tape?.id === id)
    if (!bay()) { const to = house.place.value === 'walkman' ? 'W' : 'A'; await house.playNow(id, to) }
    const b = bay()
    if (b) { if (player.motion === 'stop') player.play(b); player.goto(side, n, b); if (player.motion === 'seek') player.seek(player.bays[b].tape!.sides[side][n].start, true) }
  }

  private nowPlaying() {
    const p = this.player, tape = p.tape
    this.now.classList.toggle('on', !!tape && !(this.house.place.value === 'bench' && this.house.bench?.active))
    if (!tape) { this.shown = ''; return }
    const c = p.rec?.cut ?? p.current
    this.title.textContent = c ? c.track.title : tape.title
    const on = p.motion !== 'stop' && p.motion !== 'pause'
    fill(this.playBtn, icon(on ? 'pause' : 'play', 20))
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
    this.bar.style.transform = `scaleX(${Math.max(0, Math.min(1, k)).toFixed(4)})`
    const s = c ? `${mmss(b.pos - c.start)} / ${mmss(c.track.duration)}` : `${t('side')} ${b.side.toUpperCase()}`
    if (this.time.textContent !== s) this.time.textContent = s
  }
}
