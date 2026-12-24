/** La caja de herramientas de la mesa y la ficha de diseño. */
import type { ArtCandidate, CardStyle, LabelStyle, Look, ShellStyle, Surface } from '@shared/types'
import type { Bench, Tool } from '../bench/bench'
import { api, type Library } from '../data/library'
import type { House } from '../house'
import { defaultLook, FONTS, SCHEMES, type FontId } from '../tape/look'
import { forget } from '../tape/images'
import { DYMO, sticker, STICKER_IDS, STICKERS, WASHI } from '../tape/pieces'
import { fill, h, icon } from './dom'
import { t } from './i18n'

const INKS = ['#1b1b1d', '#b3261e', '#1f5fa8', '#2e7d4f', '#e0a100', '#c65a9c', '#e5541a', '#f2efe6']
const TOOLS: Tool[] = ['hand', 'marker', 'pen', 'chalk', 'eraser', 'sticker', 'dymo', 'text', 'washi', 'photo']

export class Craft {
  readonly root = h('section', { class: 'craft' })
  private tray = h('div', { class: 'tray paper' })
  private design = h('aside', { class: 'design paper' })
  private views = h('div', { class: 'views' })
  private showDesign = true
  private found: ArtCandidate[] | null = null
  private looking = false
  private clip: Look | null = null
  onClose: (() => void) | null = null
  onSongs: (() => void) | null = null

  constructor(private bench: Bench, private lib: Library, private house: House) {
    fill(this.root, this.views, this.design, this.tray)
    for (const s of [bench.changed, bench.focus, bench.kit, bench.selected]) (s as { on(f: () => void): void }).on(() => this.draw())
  }
  get on() { return this.root.classList.contains('on') }
  open() { this.found = null; this.root.classList.add('on'); this.draw() }
  close() { this.root.classList.remove('on') }

  draw() {
    if (!this.on || !this.bench.item) return
    const b = this.bench, f = b.focus.value, k = b.kit.value, foc = document.activeElement as HTMLInputElement | null, keep = foc?.dataset?.f, sel = keep ? [foc!.selectionStart, foc!.selectionEnd] : null
    const v = (s: Surface | 'all') => h('button', { class: `dymo ${f === s ? 'orange' : 'black'}`, 'aria-pressed': String(f === s), onclick: () => b.see(s) }, t('craft.' + s))
    fill(this.views, v('all'), v('card'), v('labelA'), v('labelB'),
      h('span', { class: 'gap' }), h('button', { class: 'round', title: t('mix.undo'), 'aria-label': t('mix.undo'), disabled: !b.canUndo, onclick: () => b.undo() }, icon('undo', 18)), h('button', { class: 'round', title: t('mix.redo'), 'aria-label': t('mix.redo'), disabled: !b.canRedo, onclick: () => b.redo() }, icon('redo', 18)),
      h('button', { class: `round ${this.showDesign ? 'on' : ''}`, title: t('craft.design'), 'aria-label': t('craft.design'), 'aria-pressed': String(this.showDesign), onclick: () => { this.showDesign = !this.showDesign; this.draw() } }, icon('design', 18)),
      h('span', { class: 'gap' }), b.item!.obj.tape.kind === 'mix' ? h('button', { class: 'dymo black', onclick: () => this.onSongs?.() }, t('mix.songs')) : null, h('button', { class: 'dymo cream', onclick: () => this.onClose?.() }, t('act.done')))
    const zoom = f !== 'all'
    this.tray.classList.toggle('on', zoom)
    if (zoom) fill(this.tray,
      h('div', { class: 'tools', role: 'toolbar' }, TOOLS.map((x) => h('button', { class: k.tool === x ? 'on' : '', title: t('craft.' + (x === 'sticker' ? 'stickers' : x)), 'aria-label': t('craft.' + (x === 'sticker' ? 'stickers' : x)), 'aria-pressed': String(k.tool === x), onclick: () => this.pick(x) }, icon(x === 'sticker' ? 'sticker' : x, 22)))),
      h('div', { class: 'opts' }, this.options()))
    this.design.classList.toggle('on', this.showDesign)
    if (this.showDesign) { const s = this.design.scrollTop; fill(this.design, this.sheet()); this.design.scrollTop = s }
    if (keep) { const e = this.root.querySelector<HTMLInputElement>(`[data-f="${keep}"]`); if (e && e !== foc) { e.focus(); if (sel && e.type === 'text') e.setSelectionRange(sel[0], sel[1]) } }
  }
  private async pick(x: Tool) {
    this.house.foley.play(x === 'marker' ? 'cap' : 'handle', 0.7)
    if (x === 'photo') { const r = await api().importImage(); if (!r) return; this.bench.setKit({ tool: 'photo', photo: { src: r.url, ratio: r.ratio } }); return }
    this.bench.setKit({ tool: x })
  }

  private options() {
    const b = this.bench, k = b.kit.value, p = b.selected.value, set = (x: Parameters<Bench['setKit']>[0]) => b.setKit(x)
    const dots = (list: string[], cur: string, f: (c: string) => void, free = true) => h('div', { class: 'swatches' }, list.map((c) => h('button', { style: `--c:${c}`, class: c === cur ? 'on' : '', 'aria-label': c, 'aria-pressed': String(c === cur), onclick: () => f(c) })), free ? h('input', { type: 'color', value: cur.slice(0, 7), 'aria-label': t('look.colors'), onchange: (e: Event) => f((e.target as HTMLInputElement).value) }) : null)
    if (k.tool === 'marker' || k.tool === 'pen' || k.tool === 'chalk') return [dots(INKS, k.color, (color) => set({ color })), h('label', { class: 'range' }, t('craft.size'), h('input', { type: 'range', min: '0.5', max: '6', step: '0.1', value: String(k.size), 'data-f': 'size', oninput: (e: Event) => { b.kit.value.size = Number((e.target as HTMLInputElement).value) } }))]
    if (k.tool === 'sticker') return h('div', { class: 'stickers' }, STICKER_IDS.map((id) => { const c = h('canvas', { width: 96, height: 96 }), g = c.getContext('2d')!, s = STICKERS[id], z = Math.min(78 / s.w, 78 / s.h); g.translate(48, 48); g.scale(z, z); sticker(g, id); return h('button', { class: k.sheet === id ? 'on' : '', 'aria-label': id, 'aria-pressed': String(k.sheet === id), onclick: () => { this.house.foley.play('peel', 0.6); set({ sheet: id }) } }, c) }))
    if (k.tool === 'dymo') return [h('input', { type: 'text', class: 'dymo-in', style: `--c:${k.dymoColor}`, value: k.dymo, maxLength: 22, placeholder: t('craft.dymo'), 'aria-label': t('craft.dymo'), 'data-f': 'dymo', oninput: (e: Event) => { const v = (e.target as HTMLInputElement).value; if (v.length > k.dymo.length) this.house.foley.play('punch', 0.7); set({ dymo: v }) } }), dots(DYMO, k.dymoColor, (dymoColor) => set({ dymoColor }), false)]
    if (k.tool === 'text') return [h('input', { type: 'text', value: k.text, maxLength: 60, placeholder: t('craft.text'), 'aria-label': t('craft.text'), 'data-f': 'text', oninput: (e: Event) => set({ text: (e.target as HTMLInputElement).value }) }), this.fonts(k.font, (font) => set({ font })), dots(INKS, k.color, (color) => set({ color }))]
    if (k.tool === 'washi') return [dots(WASHI, k.washi, (washi) => set({ washi })), h('div', { class: 'seg' }, [0, 1, 2, 3].map((n) => h('button', { class: n === k.pattern ? 'on' : '', 'aria-label': String(n + 1), onclick: () => set({ pattern: n }) }, ['⟋', '∴', '▥', '⩘'][n])))]
    if (k.tool === 'photo') return [h('div', { class: 'seg' }, (['polaroid', 'square', 'round'] as const).map((c) => h('button', { class: c === k.cut ? 'on' : '', onclick: () => set({ cut: c }) }, { polaroid: 'Polaroid', square: '▭', round: '◯' }[c]))), h('button', { class: 'text', onclick: () => void this.pick('photo') }, t('art.file'))]
    if (k.tool === 'hand' && p) {
      const pr = p
      return [pr.kind !== 'ink' ? [h('label', { class: 'range' }, '↻', h('input', { type: 'range', min: '-3.14', max: '3.14', step: '0.02', value: String(pr.rot), 'aria-label': '↻', onchange: (e: Event) => b.edit((q) => (q.kind === 'ink' ? q : { ...q, rot: Number((e.target as HTMLInputElement).value) })) })), h('label', { class: 'range' }, '⤢', h('input', { type: 'range', min: '0.3', max: '4', step: '0.05', value: String(pr.scale), 'aria-label': '⤢', onchange: (e: Event) => b.edit((q) => (q.kind === 'ink' ? q : { ...q, scale: Number((e.target as HTMLInputElement).value) })) }))] : null, h('button', { class: 'text', onclick: () => b.toFront() }, t('craft.front')), h('button', { class: 'text danger', onclick: () => b.remove() }, t('craft.del'))]
    }
    return h('span', { class: 'fine' }, t('craft.' + k.tool))
  }
  private fonts(cur: string, f: (id: FontId) => void) { return h('select', { 'aria-label': t('look.font'), style: `font-family:${FONTS[cur as FontId]?.css ?? 'inherit'}`, onchange: (e: Event) => f((e.target as HTMLSelectElement).value as FontId) }, (Object.keys(FONTS) as FontId[]).map((id) => h('option', { value: id, selected: id === cur, style: `font-family:${FONTS[id].css}` }, FONTS[id].css.replace(/'| Variable/g, '')))) }

  private sheet() {
    const b = this.bench, l = b.look, tape = b.item!.obj.tape, set = (p: Partial<Look>) => { this.house.foley.play('paper', 0.4); b.apply((x) => ({ ...x, ...p })) }
    const seg = <T extends string>(list: readonly T[], cur: T, pre: string, f: (v: T) => void) => h('div', { class: 'seg wrap' }, list.map((v) => h('button', { class: v === cur ? 'on' : '', 'aria-pressed': String(v === cur), onclick: () => f(v) }, t(pre + v))))
    const art = !!tape.album?.art, cards = (tape.kind === 'mix' ? ['lines', 'blank', 'type', 'stripes'] : art ? ['art', 'bleed', 'band', 'jp', 'grid', 'stripes', 'type', 'blank'] : ['type', 'stripes', 'blank']) as CardStyle[]
    const sec = (name: string, ...k: Parameters<typeof h>[2][]) => h('section', null, h('h3', null, name), k)
    return [
      sec(t('look.card'), seg(cards, l.card, 'card.', (card) => set({ card }))),
      sec(t('look.label'), seg(['print', 'classic', 'chrome', 'stripe', 'blank'] as LabelStyle[], l.label, 'label.', (label) => set({ label }))),
      sec(t('look.shell'), seg(['black', 'white', 'smoke', 'clear', 'color', 'glitter', 'metal'] as ShellStyle[], l.shell, 'shell.', (shell) => set({ shell }))),
      sec(t('look.tray'), seg(['clear', 'black', 'white', 'color'] as const, l.tray, 'tray.', (tray) => set({ tray }))),
      sec(t('look.colors'), h('div', { class: 'inks' }, l.colors.map((c, n) => h('input', { type: 'color', value: c, 'aria-label': `${t('look.colors')} ${n + 1}`, onchange: (e: Event) => { const q = [...l.colors] as Look['colors']; q[n] = (e.target as HTMLInputElement).value; set({ colors: q }) } })), h('button', { class: 'text', onclick: () => { const i = SCHEMES.findIndex((s) => s[0] === l.colors[0]); set({ colors: [...SCHEMES[(i + 1) % SCHEMES.length]] }) } }, t('look.scheme')))),
      sec(t('look.font'), this.fonts(l.font, (font) => set({ font }))),
      sec(t('look.wear'), h('input', { type: 'range', min: '0', max: '1', step: '0.05', value: String(l.wear), 'aria-label': t('look.wear'), onchange: (e: Event) => set({ wear: Number((e.target as HTMLInputElement).value) }) })),
      tape.album ? sec(t('look.art'), h('div', { class: 'btns col' }, h('button', { class: 'text', onclick: () => void this.art(() => api().setArt(tape.album!.id, 'file')) }, t('art.file')), h('button', { class: 'text', onclick: () => void this.art(() => api().setArt(tape.album!.id, 'original')) }, t('art.original')), this.lib.settings.value.online ? h('button', { class: 'text', disabled: this.looking, onclick: () => void this.search(tape.album!.id) }, t(this.looking ? 'art.searching' : 'art.search')) : null),
        this.found ? (this.found.length ? h('div', { class: 'prints' }, this.found.map((c) => h('button', { title: `${c.title} · ${c.artist}`, onclick: () => void this.art(() => api().applyArt(tape.album!.id, c)) }, h('img', { src: c.thumb, alt: '' }), h('span', null, `${c.title}${c.year ? ` (${c.year})` : ''}`), h('small', null, `${c.artist} · ${c.score}%`)))) : h('p', { class: 'fine' }, t('art.none'))) : null) : null,
      h('div', { class: 'btns col' }, h('button', { class: 'text', onclick: () => { this.clip = structuredClone(l); this.house.emit('toast', t('craft.copy')) ; this.draw() } }, t('craft.copy')), this.clip ? h('button', { class: 'text', onclick: () => { const { pieces: _p, ...rest } = this.clip!; b.apply((x) => ({ ...x, ...rest })) } }, t('craft.paste')) : null, h('button', { class: 'text danger', onclick: () => { b.apply(() => defaultLook(tape)) } }, t('craft.reset')))
    ]
  }
  private async art(f: () => Promise<import('@shared/types').Album | null>) {
    try {
      const a = await f()
      if (!a || !this.bench.item) return
      forget('tape://art/')
      this.lib.replaceAlbum(a)
      const tape = this.lib.get(this.bench.item.obj.tape.id)
      if (tape) { await this.house.sync(tape); this.found = null; if (!this.lib.customized(tape)) await this.bench.item.obj.restyle(this.lib.lookOf(tape)) }
      this.house.foley.play('stick')
      this.draw()
    } catch (e) { this.house.emit('toast', `${t('toast.nodisk')}: ${(e as Error).message.replace(/^.*Error: /, '')}`, 'warn') }
  }
  private async search(id: string) {
    this.looking = true; this.draw()
    try { this.found = await api().searchArt(id) } catch (e) { this.house.emit('toast', `${t('toast.nodisk')}: ${(e as Error).message.replace(/^.*Error: /, '')}`, 'warn') }
    this.looking = false; this.draw()
  }
}
