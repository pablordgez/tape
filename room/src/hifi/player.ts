/** Lógica del aparato, sin 3D: tres huecos para cinta, un cabezal que suena y las reglas de un equipo de verdad. */
import type { Settings, Track } from '@shared/types'
import type { Engine } from '../audio/engine'
import { Emitter } from '../core/bus'
import { clamp } from '../core/motion'
import { LEAD, room, sideSeconds, used, type Cut, type Side, type Tape } from '../tape/model'

export type DeckId = 'A' | 'B' | 'W'
export type Motion = 'stop' | 'play' | 'pause' | 'rew' | 'ff' | 'cue' | 'review' | 'seek'

export interface Bay {
  id: DeckId
  tape: Tape | null
  /** Cara que mira hacia fuera. */
  facing: Side
  /** Cara que está leyendo el cabezal: en una pletina con autorreverso puede no ser la de fuera. */
  side: Side
  pos: number
  open: boolean
}
export interface Recording { source: DeckId; fast: boolean; side: Side; at: number; track: Track; cut: Cut; done: number }

type Events = {
  change: []
  track: [Cut | null]
  /** Fin de cara en un aparato que no da la vuelta solo. */
  flipme: [DeckId]
  finished: [DeckId]
  recorded: [Tape, Side, Track]
  recstop: ['full' | 'end' | 'user' | 'nothing']
  trouble: [Track, string]
  reverse: [DeckId]
}

const other = (s: Side): Side => (s === 'a' ? 'b' : 'a')

export class Player extends Emitter<Events> {
  readonly bays: Record<DeckId, Bay> = {
    A: { id: 'A', tape: null, facing: 'a', side: 'a', pos: 0, open: false },
    B: { id: 'B', tape: null, facing: 'a', side: 'a', pos: 0, open: false },
    W: { id: 'W', tape: null, facing: 'a', side: 'a', pos: 0, open: false }
  }
  active: DeckId | null = null
  motion: Motion = 'stop'
  rec: Recording | null = null
  private loadedKey = ''
  private cut: Cut | null = null
  private resume = false
  private skipping = false
  /** Para oír la cara que mira hacia dentro hay que darle la vuelta a la cinta. Quien la mueve dice si se encarga. */
  turnOver: ((id: DeckId, side: Side, index: number) => boolean) | null = null
  /** Añade una canción a la cinta que se graba. Lo cumple quien guarda los mixtapes. */
  append: (t: Tape, side: Side, track: Track) => Promise<Tape> = async (t) => t

  constructor(private engine: Engine, private settings: () => Settings) {
    super()
    engine.on('arrived', () => this.arrived())
    engine.on('end', (w) => this.reachedEnd(w))
    engine.on('bad', (seg, msg) => {
      const b = this.bay, c = b?.tape?.sides[b.side][seg]
      if (!c) return
      this.emit('trouble', c.track, msg)
      if (this.cut === c && this.motion === 'play') this.next()
    })
  }

  get bay() { return this.active ? this.bays[this.active] : null }
  get tape() { return this.bay?.tape ?? null }
  get current() { return this.cut }
  get playing() { return this.motion === 'play' }
  cutAt(b: Bay, pos = b.pos) { return b.tape?.sides[b.side].find((c) => pos >= c.start - 0.05 && pos < c.end) ?? null }

  /** Segundos enrollados a la derecha vistos desde la cara A. */
  wound(b: Bay) { return b.tape ? (b.side === 'a' ? b.pos : sideSeconds(b.tape.length) - b.pos) : 0 }

  // ——— meter y sacar ———
  insert(id: DeckId, tape: Tape, facing: Side, wound: number) {
    const b = this.bays[id], L = sideSeconds(tape.length)
    b.tape = tape; b.facing = b.side = facing
    b.pos = clamp(facing === 'a' ? wound : L - wound, 0, L)
    if (!this.active || !this.bays[this.active].tape || this.motion === 'stop') this.focus(id)
    this.emit('change')
  }
  remove(id: DeckId) {
    const b = this.bays[id]
    if (this.rec) this.stopRecording('user')
    if (this.active === id) { this.engine.stop(); this.engine.unload(); this.loadedKey = ''; this.motion = 'stop'; this.setCut(null); this.active = (['A', 'B', 'W'] as const).find((k) => k !== id && this.bays[k].tape) ?? null }
    const out = { tape: b.tape, facing: b.facing, wound: this.wound(b) }
    b.tape = null
    this.emit('change')
    return out
  }
  /** La cinta del hueco cambió de contenido (se grabó o se editó). */
  refresh(tape: Tape) {
    for (const b of Object.values(this.bays)) if (b.tape?.id === tape.id) { b.tape = tape; b.pos = Math.min(b.pos, sideSeconds(tape.length)); if (this.active === b.id && this.motion !== 'play') this.loadedKey = '' }
    this.emit('change')
  }

  /** Pone un hueco bajo el cabezal. */
  private focus(id: DeckId) {
    const b = this.bays[id]
    this.active = id
    const key = b.tape ? `${id}|${b.tape.id}|${b.side}|${b.tape.sides[b.side].map((c) => c.track.id).join()}` : ''
    if (!b.tape) return
    if (key !== this.loadedKey) {
      this.loadedKey = key
      this.engine.load(b.tape.sides[b.side].map((c) => ({ track: c.track.id, url: `tape://audio/${encodeURIComponent(c.track.id)}`, start: c.start, end: c.end })), sideSeconds(b.tape.length), b.pos)
    }
    this.setCut(this.cutAt(b))
  }
  private set(m: Motion) { if (this.motion !== m) { this.motion = m; this.emit('change') } }
  private setCut(c: Cut | null) { if (c !== this.cut) { this.cut = c; this.emit('track', c) } }

  // ——— teclas ———
  play(id: DeckId = this.active ?? 'A') {
    const b = this.bays[id]
    if (!b.tape || b.open) return false
    if (this.rec && id !== this.rec.source) return false
    if (this.active !== id) { this.engine.stop(); this.focus(id) } else this.focus(id)
    if (b.pos >= sideSeconds(b.tape.length) - 0.3) {
      // al final de la cara: el autorreverso sigue por la otra; si no, hay que darle la vuelta
      if (this.settings().reverse !== 'one' && id !== 'W') this.turn(b)
      else { this.emit('flipme', id); return false }
    }
    this.skipping = false
    this.engine.play()
    this.set('play')
    return true
  }
  pause() {
    if (this.rec) return
    if (this.motion === 'play') { this.engine.pause(); this.set('pause') }
    else if (this.motion === 'pause') { this.engine.play(); this.set('play') }
  }
  toggle() { if (this.motion === 'play' || this.motion === 'pause') this.pause(); else if (this.motion !== 'stop') this.stop(); else this.play() }
  stop() {
    if (this.rec) this.stopRecording('user')
    this.engine.stop()
    this.resume = false; this.skipping = false
    this.set('stop')
  }
  /** Avance o rebobinado. Con la cinta sonando y la tecla mantenida se oye pasar. */
  wind(dir: 1 | -1, id: DeckId = this.active ?? 'A', audible = false) {
    const b = this.bays[id]
    if (!b.tape || b.open || this.rec) return false
    if (this.active !== id) { this.engine.stop(); this.focus(id) } else this.focus(id)
    this.skipping = false
    this.engine.spin(audible ? dir * 7 : dir * 34, audible)
    this.set(audible ? (dir > 0 ? 'cue' : 'review') : dir > 0 ? 'ff' : 'rew')
    return true
  }
  releaseCue() { if (this.motion === 'cue' || this.motion === 'review') this.play() }

  /** Busca el hueco entre canciones, como hacían las buenas. */
  next() { this.hop(1) }
  prev() { this.hop(-1) }
  private hop(d: 1 | -1) {
    const b = this.bay
    if (!b?.tape || this.rec) return
    const cuts = b.tape.sides[b.side], i = cuts.findIndex((c) => b.pos < c.end)
    if (d > 0) {
      const n = i < 0 ? undefined : cuts[i + 1]
      if (n) return this.seek(n.start)
      const o = b.tape.sides[other(b.side)]
      if (o.length) return this.goto(other(b.side), 0)
      return this.seek(sideSeconds(b.tape.length))
    }
    const here = i < 0 ? cuts.length - 1 : i, c = cuts[here]
    if (!c) return this.seek(0)
    if (b.pos - c.start > 3 || here === 0) {
      if (here === 0 && b.pos - c.start <= 3 && b.side === 'b' && b.tape.sides.a.length) return this.goto('a', b.tape.sides.a.length - 1)
      return this.seek(c.start)
    }
    this.seek(cuts[here - 1].start)
  }
  goto(side: Side, index: number, id: DeckId = this.active ?? 'A') {
    const b = this.bays[id], c = b.tape?.sides[side][index]
    if (!c || !b.tape || this.rec) return
    if (side !== b.side && side !== b.facing && this.turnOver?.(id, side, index)) return
    const was = this.active === id ? this.motion : 'stop'
    if (side !== b.side) { this.engine.stop(); if (id === 'W') b.facing = side; b.side = side; b.pos = sideSeconds(b.tape.length) - b.pos; this.emit('reverse', id) }
    this.focus(id)
    this.motion = was
    this.seek(c.start, true)
  }
  seek(pos: number, play = this.motion === 'play') {
    const b = this.bay
    if (!b?.tape) return
    this.focus(b.id)
    const L = sideSeconds(b.tape.length), to = clamp(pos, 0, L), d = Math.abs(to - b.pos)
    this.resume = play
    this.skipping = false
    if (d < 0.02) return this.arrived()
    this.engine.windTo(to, clamp(0.45 + d / 700, 0.55, 2.1))
    this.set('seek')
  }

  private arrived() {
    const b = this.bay
    if (!b?.tape) return
    if (this.skipping) { this.skipping = false; b.pos = sideSeconds(b.tape.length); this.sideDone(b); return }
    if (this.resume && b.pos < sideSeconds(b.tape.length) - 0.5) { this.resume = false; this.engine.play(); this.set('play') }
    else { this.resume = false; this.set('stop') }
  }
  private reachedEnd(which: 'start' | 'end') {
    const b = this.bay
    if (!b?.tape) return
    b.pos = which === 'end' ? sideSeconds(b.tape.length) : 0
    if (which === 'end' && this.motion === 'play') this.sideDone(b)
    else this.set('stop')
  }

  /** El cabezal pasa a leer la otra cara sin tocar la cinta. */
  private turn(b: Bay) {
    b.side = other(b.side)
    b.pos = sideSeconds(b.tape!.length) - b.pos
    this.emit('reverse', b.id)
    this.focus(b.id)
  }
  private sideDone(b: Bay) {
    const mode = b.id === 'W' ? 'one' : this.settings().reverse, more = b.tape!.sides[other(b.side)].length > 0
    if ((mode === 'both' && b.side === 'a' && more) || mode === 'loop') {
      this.turn(b)
      if (!b.tape!.sides[b.side].length) this.turn(b)
      if (b.pos > 1) b.pos = 0
      this.loadedKey = ''; this.focus(b.id)
      this.engine.play()
      this.motion = 'play'
      this.emit('change')
      return
    }
    this.engine.stop()
    this.set('stop')
    if (more && b.side === 'a') this.emit('flipme', b.id)
    else this.emit('finished', b.id)
  }

  /** Dar la vuelta a mano: lo de fuera pasa a dentro. */
  flipped(id: DeckId) {
    const b = this.bays[id]
    if (!b.tape) return
    b.facing = other(b.facing)
    b.pos = b.side === b.facing ? b.pos : sideSeconds(b.tape.length) - b.pos
    b.side = b.facing
    this.loadedKey = ''
    if (this.active === id) this.focus(id)
    this.emit('change')
  }

  // ——— grabación por referencias: aquí no se copia ni un byte ———
  startRecording(fast: boolean): 'ok' | 'nosource' | 'notblank' | 'full' | 'open' {
    const a = this.bays.A, b = this.bays.B
    if (!a.tape || !(a.tape.sides.a.length + a.tape.sides.b.length)) return 'nosource'
    if (b.tape?.kind !== 'mix') return 'notblank'
    if (a.open || b.open) return 'open'
    this.engine.stop()
    this.focus('A')
    const cuts = a.tape.sides[a.side], cut = cuts.find((c) => a.pos < c.end - 1) ?? cuts[0]
    if (!cut) return 'nosource'
    if (!this.arm(cut, fast)) return 'full'
    a.pos = cut.start
    this.engine.jump(cut.start)
    if (fast) this.engine.spin(8, true); else this.engine.play()
    this.motion = 'play'
    this.setCut(cut)
    this.emit('change')
    return 'ok'
  }
  private arm(cut: Cut, fast: boolean) {
    const b = this.bays.B, tape = b.tape!
    if (cut.track.missing || room(tape.length, tape.sides[b.side].map((c) => c.track), cut.track) < 0) return false
    const at = Math.max(LEAD, used(tape.sides[b.side]))
    this.rec = { source: 'A', fast, side: b.side, at, track: cut.track, cut, done: 0 }
    b.pos = at
    return true
  }
  stopRecording(why: 'full' | 'end' | 'user' | 'nothing') {
    if (!this.rec) return
    const r = this.rec, b = this.bays.B
    this.rec = null
    b.pos = r.at
    this.engine.stop()
    this.set('stop')
    this.emit('recstop', why)
    this.emit('change')
  }
  private busy = false
  private async commit(next: Cut | undefined) {
    const r = this.rec!, b = this.bays.B
    this.busy = true
    const tape = await this.append(b.tape!, r.side, r.track)
    b.tape = tape
    this.emit('recorded', tape, r.side, r.track)
    this.busy = false
    if (!this.rec) return
    if (!next) { r.at = used(tape.sides[r.side]); this.stopRecording('end') }
    else if (!this.arm(next, r.fast)) { r.at = used(tape.sides[r.side]); this.stopRecording('full') }
    else this.emit('change')
  }

  /** Llamado en cada fotograma. */
  update() {
    const b = this.bay
    if (!b?.tape || !this.loadedKey) return
    const L = sideSeconds(b.tape.length)
    if (this.motion !== 'stop' && this.motion !== 'pause') b.pos = clamp(this.engine.pos, 0, L)
    if (this.motion === 'play' && !this.rec) {
      const end = used(b.tape.sides[b.side])
      // salto de silencio: la cinta corre sola hasta el final de la cara
      if (b.pos > end + 2.2 && L - b.pos > 1.5 && !this.skipping) { this.skipping = true; this.engine.windTo(L, clamp((L - b.pos) / 500, 0.8, 2.2)) }
    }
    if (this.rec && !this.busy) {
      const r = this.rec
      r.done = clamp((b.pos - r.cut.start) / (r.cut.end - r.cut.start))
      this.bays.B.pos = r.at + r.done * r.track.duration
      if (b.pos >= r.cut.end - 0.02) { const cuts = b.tape.sides[b.side]; void this.commit(cuts[cuts.indexOf(r.cut) + 1]) }
    }
    if (this.motion !== 'seek') this.setCut(this.cutAt(b))
  }
}
