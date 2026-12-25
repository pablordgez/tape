/** El cuaderno: componer una mixtape eligiendo canciones cara a cara. */
import { TAPE_LENGTHS, type Mixtape, type TapeLength, type Track } from '@shared/types'
import type { Library } from '../data/library'
import type { House } from '../house'
import { bestSplit, mmss, room, sideSeconds, type Side, type Tape } from '../tape/model'
import { cap, fill, h, icon, patch } from './dom'
import { t } from './i18n'

type Snap = Pick<Mixtape, 'a' | 'b' | 'length' | 'title'>

export class Mixer {
  readonly root = h('section', { class: 'mixer shell', 'aria-label': t('mix.songs') })
  private id: string | null = null
  private side: Side = 'a'
  private q = ''
  private results = h('ul', { class: 'found', 'data-snap': '' })
  private body = h('div', { class: 'cols' })
  private past: Snap[] = []; private future: Snap[] = []
  private drag: { from: 'lib'; track: string } | { from: Side; i: number } | null = null
  private sure = false
  onClose: (() => void) | null = null
  onDecor: (() => void) | null = null

  constructor(private lib: Library, private house: House) {}
  get on() { return this.root.classList.contains('on') }
  get mixId() { return this.id }
  open(id: string) { this.id = id; this.side = 'a'; this.past = []; this.future = []; this.q = ''; this.sure = false; this.root.classList.add('on'); this.draw() }
  close() { this.root.classList.remove('on'); this.id = null }

  private get tape(): Tape | null { return this.id ? (this.lib.get(this.id) ?? null) : null }
  private snap(): Snap { const m = this.tape!.mix!; return { a: [...m.a], b: [...m.b], length: m.length, title: m.title } }
  private edit(f: (m: Snap) => void, record = true) {
    if (!this.id) return
    if (record) { this.past.push(this.snap()); if (this.past.length > 100) this.past.shift(); this.future = [] }
    const tape = this.lib.editMix(this.id, (m) => f(m))
    if (tape) void this.house.sync(tape)
    this.draw()
  }
  undo(redo: boolean) {
    const from = redo ? this.future : this.past, to = redo ? this.past : this.future, s = from.pop()
    if (!s || !this.on) return false
    to.push(this.snap())
    this.edit((m) => Object.assign(m, s), false)
    this.house.foley.play('paper', 0.5)
    return true
  }

  private tracksOf(s: Side) { return this.tape!.sides[s].map((c) => c.track) }
  private fits(s: Side, tr: Track) { return room(this.tape!.length, this.tracksOf(s), tr) >= 0 }
  private put(s: Side, tr: Track, at?: number) {
    if (!this.fits(s, tr)) { this.house.foley.play('lever', 0.6, 0.7); this.house.emit('toast', `${t('mix.nofit')}: ${tr.title}`, 'warn'); return }
    this.house.foley.play('punch', 0.5)
    this.edit((m) => { m[s].splice(at ?? m[s].length, 0, tr.id) })
  }
  /** Reparte lo elegido entre las dos caras sin cambiar el orden. */
  private spread() {
    const all = [...this.tracksOf('a'), ...this.tracksOf('b')], k = bestSplit(all)
    if (k.longest > sideSeconds(this.tape!.length)) return this.house.emit('toast', t('mix.nofit'), 'warn')
    this.edit((m) => { m.a = all.slice(0, k.at).map((x) => x.id); m.b = all.slice(k.at).map((x) => x.id) })
    this.house.foley.play('paper')
  }

  draw() {
    const tape = this.tape
    if (!tape) return
    const m = tape.mix!
    const col = (s: Side) => {
      const tr = this.tracksOf(s), left = room(tape.length, tr), L = sideSeconds(tape.length)
      const mark = (e: DragEvent, on: boolean) => (e.currentTarget as HTMLElement).classList.toggle('over', on)
      const list = h('ol', {
        class: 'cut', 'data-side': s,
        ondragover: (e: DragEvent) => { e.preventDefault(); mark(e, true) }, ondragleave: (e: DragEvent) => mark(e, false),
        ondrop: (e: DragEvent) => { e.preventDefault(); mark(e, false); const li = (e.target as HTMLElement).closest('li'), at = li ? Number(li.dataset.i) : tr.length; this.dropped(s, at) }
      }, tr.length ? tr.map((x, i) => h('li', { draggable: true, 'data-k': `${x.id}|${tr.slice(0, i).filter((q) => q.id === x.id).length}`, 'data-i': String(i), class: x.missing ? 'gone' : '', ondragstart: () => { this.drag = { from: s, i } } },
        h('span', { class: 'n' }, i + 1), h('span', { class: 'ti' }, x.title, h('em', null, x.artist)), h('time', null, mmss(x.duration)),
        h('span', { class: 'mv' }, h('button', { 'aria-label': `${t('mix.up')}: ${x.title}`, disabled: !i, onclick: () => this.edit((q) => { q[s].splice(i - 1, 0, ...q[s].splice(i, 1)) }) }, icon('up', 15)), h('button', { 'aria-label': `${t('mix.down')}: ${x.title}`, disabled: i === tr.length - 1, onclick: () => this.edit((q) => { q[s].splice(i + 1, 0, ...q[s].splice(i, 1)) }) }, icon('down', 15)), h('button', { 'aria-label': `${t('mix.remove')}: ${x.title}`, onclick: () => { this.house.foley.play('peel', 0.5); this.edit((q) => { q[s].splice(i, 1) }) } }, icon('close', 15))))) : h('li', { class: 'none', 'data-i': '0' }, t('mix.empty')))
      return h('div', { class: `side ${this.side === s ? 'on' : ''}`, 'data-k': s, 'data-snap': '', onclick: () => { if (this.side !== s) { this.side = s; this.draw() } } },
        h('h3', null, h('b', null, s.toUpperCase()), h('span', null, `${mmss(left)} ${t('mix.left')}`)),
        h('div', { class: 'gauge' }, tr.map((x) => h('i', { style: `width:${(x.duration / L) * 100}%`, title: x.title }))), list)
    }
    if (!this.root.querySelector('header')) fill(this.root, h('header'), this.body)
    patch(this.root.querySelector('header')!,
      h('div', { class: 'label' }, h('b', null, 'C-' + m.length), h('input', { class: 'title', value: m.title, 'aria-label': t('mix.title'), maxLength: 60, onchange: (e: Event) => { const v = (e.target as HTMLInputElement).value.trim() || t('mix.untitled'); this.edit((q) => { q.title = v }) } })),
      cap(t('act.done'), () => this.onClose?.(), { tone: 'orange' }),
      h('div', { class: 'bar' },
        h('select', { 'aria-label': t('mix.length'), onchange: (e: Event) => { const l = Number((e.target as HTMLSelectElement).value) as TapeLength; const ok = (['a', 'b'] as const).every((s) => room(l, this.tracksOf(s)) >= 0); if (ok) this.edit((q) => { q.length = l }); else { this.house.emit('toast', t('mix.nofit'), 'warn'); this.draw() } } }, TAPE_LENGTHS.map((l) => h('option', { value: String(l), selected: l === m.length }, `C-${l}  ·  ${l / 2} ${t('min')} ${t('mix.perside')}`))),
        h('button', { class: 'ic', title: t('mix.undo'), 'aria-label': t('mix.undo'), disabled: !this.past.length, onclick: () => this.undo(false) }, icon('undo', 18)), h('button', { class: 'ic', title: t('mix.redo'), 'aria-label': t('mix.redo'), disabled: !this.future.length, onclick: () => this.undo(true) }, icon('redo', 18)),
        cap(t('mix.shuffle'), () => this.spread(), { class: 'small' }),
        cap(t(this.sure ? 'mix.sure' : 'mix.delete'), () => { if (!this.sure) { this.sure = true; this.draw(); setTimeout(() => { this.sure = false; if (this.on) this.draw() }, 2600) } else this.bin() }, { k: 'bin', tone: this.sure ? 'red' : 'pearl', class: 'small' }),
        h('span', { class: 'gap' }), cap(t('mix.decor'), () => this.onDecor?.(), { class: 'small' })))
    const search = this.body.querySelector('input.q') as HTMLInputElement | null
    if (!search) fill(this.body, h('div', { class: 'pick' }, h('input', { class: 'q', type: 'search', placeholder: t('mix.search'), 'aria-label': t('mix.search'), oninput: (e: Event) => { this.q = (e.target as HTMLInputElement).value; this.find() } }), this.results), h('div', { class: 'sides' }))
    patch(this.body.querySelector('.sides')!, col('a'), col('b'))
    this.find()
  }
  private find() {
    const list = this.lib.searchTracks(this.q, 80)
    patch(this.results, list.length ? list.map((x) => {
      const ok = this.fits(this.side, x)
      return h('li', { draggable: true, 'data-k': x.id, class: ok ? '' : 'big', ondragstart: () => { this.drag = { from: 'lib', track: x.id } } }, h('button', { title: `${t('mix.add')} ${this.side.toUpperCase()}`, onclick: () => this.put(this.side, x) }, h('span', { class: 'ti' }, x.title, h('em', null, x.artist)), h('time', null, mmss(x.duration)), icon('plus', 16)))
    }) : h('li', { class: 'none' }, this.lib.albums.length ? t('search.none') : t('mix.nolib')))
  }
  private dropped(s: Side, at: number) {
    const d = this.drag
    this.drag = null
    if (!d) return
    if (d.from === 'lib') { const x = this.lib.track(d.track); if (x) this.put(s, x, at); return }
    const x = this.tracksOf(d.from)[d.i]
    if (d.from !== s && !this.fits(s, x)) return this.house.emit('toast', `${t('mix.nofit')}: ${x.title}`, 'warn')
    this.house.foley.play('punch', 0.5)
    this.edit((m) => { const [id] = m[d.from].splice(d.i, 1); m[s].splice(d.from === s && at > d.i ? at - 1 : at, 0, id) })
  }
  private bin() {
    const id = this.id!, i = this.house.items.get(id)
    this.close()
    this.onClose?.()
    void (async () => { if (i) await this.house.putAway(i); this.lib.deleteMix(id); this.house.foley.play('stick', 1, 0.7) })()
  }
}

/** Elegir longitud antes de estrenar una cinta. */
export function pickLength(done: (l: TapeLength | null) => void) {
  const end = (l: TapeLength | null) => { el.remove(); removeEventListener('keydown', esc, true); done(l) }
  const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); end(null) } }
  const el = h('div', { class: 'veil on', onclick: (e: MouseEvent) => { if (e.target === el) end(null) } }, h('div', { class: 'lengths shell', 'data-snap': '', role: 'dialog', 'aria-label': t('mix.pick') }, h('h2', null, t('mix.pick')), h('div', null, TAPE_LENGTHS.map((l) => h('button', { onclick: () => end(l) }, h('span', { class: 'win' }, h('i'), h('i')), h('b', null, l), h('small', null, `${l / 2} ${t('min')} ${t('mix.perside')}`))))))
  addEventListener('keydown', esc, true)
  document.querySelector('#ui')!.append(el)
  ;(el.querySelector('button:nth-child(4)') as HTMLElement)?.focus()
}
