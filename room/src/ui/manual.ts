/** El manual de instrucciones: los ajustes que no son un objeto del cuarto. */
import type { Settings } from '@shared/types'
import type { Engine } from '../audio/engine'
import { api, type Library } from '../data/library'
import type { House } from '../house'
import { HOURS } from '../world/fixtures'
import { fill, h, icon } from './dom'
import { plural, t } from './i18n'
import { ACTIONS, keyOf, prettyKey } from './keys'

const PAGES = ['music', 'sound', 'room', 'look', 'access', 'keys'] as const
type Page = (typeof PAGES)[number]
const WALLS = ['#2f5c5c', '#6f3d2e', '#8a7a4d', '#3d4a63', '#59623f', '#7d4a5a', '#b9a98a', '#2b2a2d']

export class Manual {
  readonly root = h('div', { class: 'veil', onclick: (e: MouseEvent) => { if (e.target === this.root) this.close() } })
  private page: Page = 'music'
  private outs: { id: string; label: string }[] = []
  private back: HTMLElement | null = null
  private listening: string | null = null

  constructor(private lib: Library, private engine: Engine, private house: House, private addMusic: () => void) {
    lib.settings.on(() => { if (this.on && !this.root.querySelector('input[type=range]:active')) this.draw() })
    lib.changed.on(() => { if (this.on) this.draw() })
    navigator.mediaDevices?.addEventListener('devicechange', () => void this.devices())
  }
  get on() { return this.root.classList.contains('on') }
  async devices() { this.outs = (await this.engine.outputs()).filter((o) => o.id !== 'communications'); if (this.on) this.draw() }
  open(p: Page = this.page) {
    this.page = p
    this.back = document.activeElement as HTMLElement
    this.root.classList.add('on')
    this.house.foley.play('paper')
    this.draw()
    void this.devices()
    ;(this.root.querySelector('.tabs [aria-selected=true]') as HTMLElement | null)?.focus()
  }
  close() { if (!this.on) return; this.root.classList.remove('on'); this.listening = null; this.house.foley.play('paper', 0.6); this.back?.focus?.() }

  private draw() {
    const keep = this.root.querySelector('.page')?.scrollTop ?? 0, foc = (document.activeElement as HTMLElement)?.dataset?.f
    fill(this.root, h('div', { class: 'manual paper', role: 'dialog', 'aria-modal': 'true', 'aria-label': t('man.title') },
      h('header', null, h('h1', null, 'TAPE'), h('p', null, t('man.title')), h('button', { class: 'close', 'aria-label': t('man.close'), onclick: () => this.close() }, icon('close', 20))),
      h('div', { class: 'tabs', role: 'tablist' }, PAGES.map((p) => h('button', { role: 'tab', 'aria-selected': String(p === this.page), 'data-f': 'tab' + p, onclick: () => { this.page = p; this.house.foley.play('paper', 0.4); this.draw() } }, t('man.' + p)))),
      h('div', { class: 'page', role: 'tabpanel' }, this[this.page]())))
    const pg = this.root.querySelector('.page')
    if (pg) pg.scrollTop = keep
    if (foc) (this.root.querySelector(`[data-f="${foc}"]`) as HTMLElement | null)?.focus()
  }

  // ————— piezas —————
  private get s() { return this.lib.settings.value }
  private set = (p: Partial<Settings>) => this.lib.set(p)
  private row(label: string, ctl: Node, note?: string) { return h('div', { class: 'row' }, h('div', { class: 'lab' }, label, note ? h('small', null, note) : null), ctl) }
  private seg<T extends string | number | boolean>(key: string, vals: readonly T[], cur: T, label: (v: T) => string, set: (v: T) => void) {
    return h('div', { class: 'seg', role: 'radiogroup' }, vals.map((v) => h('button', { role: 'radio', 'aria-checked': String(v === cur), class: v === cur ? 'on' : '', 'data-f': key + v, onclick: () => { this.house.foley.play('lever', 0.6); set(v) } }, label(v))))
  }
  private slide(key: keyof Settings, lo = 0, hi = 1) {
    return h('input', { type: 'range', min: String(lo), max: String(hi), step: '0.01', value: String(this.s[key]), 'data-f': key, 'aria-label': key, oninput: (e: Event) => this.set({ [key]: Number((e.target as HTMLInputElement).value) }) })
  }
  private toggle(key: keyof Settings) { const on = !!this.s[key]; return h('button', { class: `switch ${on ? 'on' : ''}`, role: 'switch', 'aria-checked': String(on), 'data-f': key, onclick: () => { this.house.foley.play('lever', 0.6); this.set({ [key]: !on }) } }, h('i')) }

  // ————— páginas —————
  private music() {
    return [
      h('h2', null, t('man.folders')),
      this.lib.folders.length ? h('ul', { class: 'folders' }, this.lib.folders.map((f) => h('li', null, h('span', { title: f.path }, f.path), h('small', null, f.missing ? t('man.offline') : plural(f.tracks, 'song', 'songs')), h('button', { class: 'text', onclick: async () => { this.lib.take(await api().removeFolder(f.path)) } }, t('man.remove'))))) : h('p', null, t('box.empty')),
      h('div', { class: 'btns' }, h('button', { class: 'dymo orange', onclick: () => this.addMusic() }, t('man.add')), this.lib.folders.length ? h('button', { class: 'dymo black', onclick: async () => { this.lib.take(await api().rescan()) } }, t('man.rescan')) : null),
      h('p', { class: 'fine' }, t('man.readonly')),
      this.row(t('man.online'), this.toggle('online'), t('man.online.d')),
      this.row(t('man.welcome'), h('button', { class: `switch ${this.s.welcome ? 'on' : ''}`, role: 'switch', 'aria-checked': String(this.s.welcome), 'data-f': 'welcome', onclick: async () => { await api().saveSettings({ welcome: !this.s.welcome }); this.set({ welcome: !this.s.welcome }); setTimeout(async () => this.lib.take(await api().load()), 600) } }, h('i'))),
      this.row(t('man.lang'), this.seg('lang', ['auto', 'es', 'en'] as const, this.s.lang, (v) => ({ auto: t('man.auto'), es: 'Español', en: 'English' })[v], (lang) => this.set({ lang })))
    ]
  }
  private sound() {
    const s = this.s
    return [
      this.row(t('man.output'), h('select', { 'data-f': 'out', 'aria-label': t('man.output'), onchange: (e: Event) => this.set({ output: (e.target as HTMLSelectElement).value }) }, h('option', { value: 'default', selected: s.output === 'default' }, t('man.default')), this.outs.filter((o) => o.id !== 'default').map((o) => h('option', { value: o.id, selected: o.id === s.output }, o.label || o.id.slice(0, 8))))),
      this.row(t('knob.volume'), this.slide('volume')), this.row(t('knob.bass'), this.slide('bass', -1)), this.row(t('knob.treble'), this.slide('treble', -1)), this.row(t('knob.balance'), this.slide('balance', -1)),
      this.row(t('man.tape'), this.toggle('tapeSound'), t('man.tape.d')),
      s.tapeSound ? [this.row(t('man.type'), this.seg('type', [1, 2, 4] as const, s.tapeType, (v) => ({ 1: 'I', 2: 'II', 4: 'IV' })[v], (tapeType) => this.set({ tapeType }))), this.row(t('man.hiss'), this.slide('hiss')), this.row(t('man.wow'), this.slide('wow')), this.row(t('man.sat'), this.slide('saturation'))] : null,
      this.row(t('man.reverse'), this.seg('rev', ['one', 'both', 'loop'] as const, s.reverse, (v) => t('rev.' + v), (reverse) => this.set({ reverse }))),
      this.row(t('man.foley'), this.slide('foley')),
      this.row(t('man.amb'), this.seg('amb', ['off', 'rain', 'night', 'room'] as const, s.ambience, (v) => t('amb.' + v), (ambience) => this.set({ ambience }))),
      s.ambience !== 'off' ? this.row(t('man.ambvol'), this.slide('ambienceVolume')) : null
    ]
  }
  private room() {
    const s = this.s, hour = s.hour === 'auto' ? 'auto' : (Object.entries(HOURS).find(([, v]) => v === s.hour)?.[0] ?? 'auto')
    return [
      this.row(t('man.hour'), this.seg('hour', ['auto', 'dawn', 'day', 'dusk', 'night'] as const, hour as 'auto', (v) => t('hour.' + v), (v) => this.set({ hour: v === 'auto' ? 'auto' : HOURS[v as keyof typeof HOURS] }))),
      this.row(t('lamp'), this.toggle('lamp')), this.row(t('rack.light'), this.toggle('rack')), this.row(t('man.ambient'), this.slide('ambient')), this.row(t('blinds'), this.slide('blinds')),
      this.row(t('man.wall'), h('div', { class: 'swatches' }, WALLS.map((c) => h('button', { style: `--c:${c}`, class: c === s.wall ? 'on' : '', 'aria-label': c, 'aria-pressed': String(c === s.wall), 'data-f': c, onclick: () => this.set({ wall: c }) })), h('input', { type: 'color', value: s.wall, 'aria-label': t('man.wall'), oninput: (e: Event) => this.set({ wall: (e.target as HTMLInputElement).value }) }))),
      this.row(t('man.gear'), this.seg('gear', ['silver', 'black', 'champagne'] as const, s.gear, (v) => t('gear.' + v), (gear) => this.set({ gear }))),
      this.row(t('man.ritual'), this.seg('ritual', ['full', 'quick'] as const, s.ritual, (v) => t('ritual.' + v), (ritual) => this.set({ ritual })))
    ]
  }
  private look() { return [this.row(t('man.quality'), this.seg('q', ['auto', 'low', 'medium', 'high'] as const, this.s.quality, (v) => t('q.' + v), (quality) => this.set({ quality })))] }
  private access() {
    return [
      this.row(t('man.motion'), this.seg('mo', ['auto', 'on', 'off'] as const, this.s.reducedMotion, (v) => t('opt.' + v), (reducedMotion) => this.set({ reducedMotion }))),
      this.row(t('man.calm'), this.toggle('calmLights')), this.row(t('man.big'), this.toggle('bigText'))
    ]
  }
  private keys() {
    return [
      h('p', null, t('k.arrows')), h('p', { class: 'fine' }, t('man.keyhint')),
      h('div', { class: 'keys' }, ACTIONS.map((a) => h('button', { 'data-f': 'k' + a, class: this.listening === a ? 'wait' : '', onclick: () => { this.listening = a; this.draw() } }, h('span', null, t('k.' + a)), h('kbd', null, this.listening === a ? t('man.presskey') : prettyKey(keyOf(a, this.s.keys)))))),
      h('button', { class: 'text', onclick: () => this.set({ keys: {} }) }, t('man.keysreset'))
    ]
  }
  /** Devuelve cierto si la tecla era para el manual. */
  key(e: KeyboardEvent) {
    if (!this.on) return false
    if (this.listening) { e.preventDefault(); if (e.key !== 'Escape' && !['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) this.set({ keys: { ...this.s.keys, [this.listening]: (e.ctrlKey ? 'Ctrl+' : '') + e.key } }); this.listening = null; this.draw(); return true }
    if (e.key === 'Escape') { this.close(); return true }
    if (e.key === 'Tab') {
      const f = [...this.root.querySelectorAll<HTMLElement>('button, input, select')], a = document.activeElement
      if (e.shiftKey && a === f[0]) { e.preventDefault(); f.at(-1)?.focus() } else if (!e.shiftKey && a === f.at(-1)) { e.preventDefault(); f[0]?.focus() }
    }
    return true
  }
}
