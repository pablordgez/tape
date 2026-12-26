/** El ritual: quién tiene cada cinta, por dónde pasa y qué ocurre cuando la tocas. */
import { CylinderGeometry, Euler, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import type { Engine } from './audio/engine'
import { Body } from './core/body'
import { Emitter, Signal } from './core/bus'
import type { Grab, Hands } from './core/hands'
import { clamp, damp, ticker } from './core/motion'
import { type Library, woundOf } from './data/library'
import type { Hifi } from './hifi/hifi'
import type { DeckId, Player } from './hifi/player'
import type { Walkman } from './hifi/walkman'
import type { Shelf } from './shelf/shelf'
import { sideSeconds, used, type Side, type Tape } from './tape/model'
import { IN_CASE, TapeObject } from './tape/object'
import { t } from './ui/i18n'
import type { Stage } from './world/stage'
import { VIEWS, type Place } from './world/views'

export interface Spot { side: Side; n: number }
export interface Item {
  obj: TapeObject
  box: Body
  reel: Body
  boxAt: 'hand' | 'park' | 'bench' | 'moving'
  reelAt: 'case' | 'hand' | 'bench' | 'moving' | DeckId
  facing: Side
  wound: number
  run: number
}

const PARK: Record<DeckId, { p: Vector3; q: Quaternion }> = {
  A: { p: new Vector3(-3.95, 3.632, -0.62), q: new Quaternion().setFromEuler(new Euler(-0.09, 0.2, 0)) },
  B: { p: new Vector3(-1.3, 3.632, -0.7), q: new Quaternion().setFromEuler(new Euler(-0.09, -0.16, 0)) },
  W: { p: new Vector3(1.45, 0.546, 1.15), q: new Quaternion().setFromEuler(new Euler(-0.05, -0.12, 0)) }
}
const FLIP = new Matrix4().makeRotationY(Math.PI)
const flipQ = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)

export class House extends Emitter<{ toast: [string, ('info' | 'warn')?]; hand: []; settle: [] }> {
  readonly place = new Signal<Place>('room')
  readonly items = new Map<string, Item>()
  hand: Item | null = null
  /** Giro que la persona le da a lo que tiene en la mano. */
  private spin = { yaw: 0, pitch: 0, vy: 0, vp: 0, drag: false, idle: 0 }
  private carry: { item: Item; near: DeckId | 'case' | null } | null = null
  private pencil: Group
  private taken = { id: '', at: 0 }
  private saveAt = 0
  /** Hueco cuya cinta está dándose la vuelta sola, y la canción que se buscará después. */
  private turning: { id: DeckId; then: Spot | null } | null = null
  /** La mesa se encarga de lo suyo cuando hay algo encima. */
  bench: { active: boolean; open(i: Item): void; leave(): Promise<void> } | null = null

  constructor(readonly stage: Stage, readonly lib: Library, readonly shelf: Shelf, readonly player: Player, readonly hifi: Hifi, readonly walkman: Walkman, readonly engine: Engine, readonly hands: Hands) {
    super()
    this.pencil = makePencil()
    stage.scene.add(this.pencil)
    hifi.hubAngle = (id) => this.angles(id)
    // minimizada nadie ve la cinta girar: ahí basta con que el cabezal lea la otra cara
    player.turnOver = (id, side, n) => { if (document.hidden) return false; void this.flip(id, { side, n }); return true }
  }
  get foley() { return this.engine.foley }
  angles(id: DeckId) { const i = this.inBay(id); return i ? i.obj.hubAngles(i.facing) : null }
  /** Hay un casete suelto en la mano, listo para meterlo. */
  get loose() { return this.hand?.reelAt === 'hand' && !this.bench?.active }
  busy(id: DeckId) { return this.turning?.id === id }
  private get brief() { return this.quick || this.lib.settings.value.ritual === 'quick' || this.stage.rig.reduced }
  inBay(id: DeckId) { for (const i of this.items.values()) if (i.reelAt === id) return i; return null }

  // ————— moverse —————
  go(p: Place, instant = false) {
    const from = this.place.value
    if (from === 'bench' && p !== 'bench' && this.bench?.active) void this.bench.leave()
    this.stage.rig.go(VIEWS[p], instant)
    this.place.value = p
    this.walkman.hold(p === 'walkman')
    this.shelf.hover = p === 'shelf' ? this.shelf.hover : null
    if (from !== p && !instant) this.foley.play('handle', 0.12, 0.7)
    this.focus()
    this.hands.refresh()
  }
  private focus() {
    const h = this.hand
    const L = this.stage.light
    L.hush.target = h && h.boxAt !== 'bench' && h.reelAt !== 'hand' ? 1 : 0
    this.stage.rig.near = !h || h.boxAt === 'bench' ? null : h.reelAt === 'hand' ? { dist: 5.4, blur: 0.12 } : { dist: 3, blur: 0.85 }
    this.emit('hand')
  }

  // ————— poses de la mano —————
  private rotation(q: Quaternion) {
    const s = this.spin
    return q.copy(this.stage.rig.quaternion).multiply(_q.setFromAxisAngle(X, s.pitch)).multiply(_q.setFromAxisAngle(Y, s.yaw))
  }
  private boxPose = (p: Vector3, q: Quaternion) => {
    const h = this.hand, open = h?.obj.open, wide = this.stage.width / this.stage.height, side = wide > 1.25 ? -0.34 : 0
    this.stage.rig.hand(p, (open ? 0.34 : 0) + side * (open ? 0.75 : 1), 0.03 + Math.sin(ticker.time * 0.9) * 0.008, open ? 3.35 : 2.95)
    this.rotation(q)
  }
  private loosePose = (p: Vector3, q: Quaternion) => {
    const w = this.place.value === 'walkman'
    this.stage.rig.hand(p, w ? -0.75 : 0, (w ? 0 : this.place.value === 'deck' ? -0.72 : -0.1) + Math.sin(ticker.time * 0.9) * 0.01, w ? 3.7 : this.place.value === 'deck' ? 5.6 : 3.1)
    this.rotation(q)
    if (this.hand?.facing === 'b') q.multiply(flipQ)
  }
  private reset() { Object.assign(this.spin, { yaw: 0, pitch: 0, vy: 0, vp: 0, idle: 9 }) }

  // ————— coger y guardar —————
  private make(tape: Tape): Item {
    const obj = new TapeObject(tape, this.lib.lookOf(tape), t), { side, wound } = woundOf(tape, this.lib.state(tape.id))
    obj.wind(wound)
    const i: Item = { obj, box: new Body(obj.case), reel: new Body(obj.cassette), boxAt: 'moving', reelAt: 'case', facing: side, wound, run: 0 }
    this.stage.scene.add(obj.case, obj.cassette)
    this.items.set(tape.id, i)
    this.shelf.out.add(tape.id)
    i.box.swing = 1
    return i
  }
  private seated(i: Item) { return i.facing === 'a' ? IN_CASE.clone() : IN_CASE.clone().multiply(FLIP) }
  private claim(i: Item) { const r = ++i.run; return () => i.run === r && this.items.get(i.obj.tape.id) === i }

  /** Saca una cinta de la estantería y la trae a la mano. */
  async take(id: string): Promise<Item | null> {
    const tape = this.lib.get(id)
    if (!tape) return null
    const live = this.items.get(id)
    if (live) {
      if (live === this.hand) return live
      const bay = (['A', 'B', 'W'] as const).find((k) => live.reelAt === k)
      if (bay) { this.go(bay === 'W' ? 'walkman' : 'deck'); this.emit('toast', t('toast.busy')); return null }
      // iba camino de la estantería: vuelve a la mano
      if (live.reelAt === 'case') { if (this.hand) void this.putAway(this.hand); this.claim(live); this.hand = live; this.reset(); live.boxAt = 'hand'; live.box.feel(1.75, 0.82); live.box.chase(this.boxPose); this.focus() }
      return live
    }
    if (this.hand) void this.putAway(this.hand)
    const i = this.make(tape), p = new Vector3(), q = new Quaternion()
    this.shelf.pose(id, p, q)
    i.box.place(p, q)
    i.reel.dock(i.obj.case, this.seated(i), true)
    this.reset()
    this.taken = { id, at: performance.now() }
    this.foley.play('shelfOut')
    const ok = this.claim(i)
    // primero sale recta de la balda y luego gira hacia ti
    i.box.feel(3.2, 1)
    p.z += 0.8
    void i.box.to(p, q)
    this.hand = i
    this.focus()
    await ticker.wait(this.quick ? 0.1 : 0.17)
    if (!ok()) return i
    i.box.feel(1.75, 0.82)
    i.boxAt = 'hand'
    i.box.chase(this.boxPose)
    this.focus()
    return i
  }

  toggleCase(i = this.hand) {
    if (!i || i.reelAt !== 'case') return
    i.obj.open = !i.obj.open
    this.foley.play(i.obj.open ? 'caseOpen' : 'caseClose')
    if (i.obj.open) this.reset()
    this.emit('hand')
  }

  /** El casete sale de la caja y queda en la mano; la caja se aparta donde se vea la portada. */
  async takeOut(i = this.hand, to: DeckId = 'A'): Promise<boolean> {
    if (!i || i.reelAt !== 'case') return false
    const ok = this.claim(i)
    this.reset()
    if (!i.obj.open) { i.obj.open = true; this.foley.play('caseOpen'); this.emit('hand') }
    await ticker.until(() => i.obj.lidSpring.value > 1.7, 1.2)
    if (!ok()) return false
    this.foley.play('tapeOut')
    i.reelAt = 'hand'
    i.reel.feel(2, 0.85)
    if (this.place.value !== 'deck' && this.place.value !== 'walkman') this.go(to === 'W' ? 'walkman' : 'deck')
    i.reel.chase(this.loosePose)
    this.focus()
    if (to !== 'W' && !this.player.bays[to].open && !this.player.bays[to].tape) this.hifi.openDoor(to)
    if (to === 'W' && !this.player.bays.W.open && !this.player.bays.W.tape) this.walkman.openDoor()
    await ticker.wait(this.quick ? 0.05 : 0.28)
    if (!ok()) return false
    this.park(i, to)
    return true
  }
  private park(i: Item, to: DeckId) {
    i.obj.open = false
    i.boxAt = 'park'
    i.box.feel(1.35, 0.95)
    void i.box.to(PARK[to].p, PARK[to].q).then(() => { if (i.boxAt === 'park') this.foley.play('stick', 0.35) })
  }

  /** De la mano a un hueco: puerta, guía y clic. */
  async insert(i: Item, id: DeckId) {
    const other = this.inBay(id), w = id === 'W'
    if (other === i || this.busy(id) || (i.reelAt === 'bench' && this.bench?.active)) return
    let mine = this.claim(i)
    this.carry = null
    if (other) { await this.eject(id); void this.putAway(other); await ticker.wait(0.45); if (!mine()) return }
    if (i.reelAt === 'case') { if (!(await this.takeOut(i, id))) return; mine = this.claim(i) }
    this.reset()
    if (this.place.value !== (w ? 'walkman' : 'deck')) this.go(w ? 'walkman' : 'deck')
    if (w) this.walkman.openDoor(); else if (!this.player.bays[id].open) this.hifi.openDoor(id)
    const seat = w ? this.walkman.seat : this.hifi.seats[id], face = i.facing === 'a' ? new Matrix4() : FLIP
    await ticker.until(() => (w ? this.walkman.door.value : this.hifi.doors[id as 'A'].value) > 0.75, 1.5)
    if (!mine()) return
    i.reelAt = 'moving'
    if ((i.boxAt as string) !== 'park' && (i.boxAt as string) !== 'bench') this.park(i, id)
    else if (i.boxAt === 'park') void i.box.to(PARK[id].p, PARK[id].q)
    if (this.hand === i) this.hand = null
    this.focus()
    i.reel.feel(this.quick ? 3.4 : 2.3, 0.95)
    await i.reel.dock(seat, new Matrix4().makeTranslation(0, w ? 0 : 0.66, w ? 0.75 : 0.05).multiply(face))
    if (!mine()) return
    i.reel.feel(3.6, 0.8)
    await i.reel.dock(seat, face)
    if (!mine()) return
    this.foley.play('tapeIn')
    i.reelAt = id
    this.player.insert(id, i.obj.tape, i.facing, i.wound)
    this.emit('settle')
  }

  /** Abre la puerta; la cinta se queda dentro hasta que la cojas. */
  async eject(id: DeckId) {
    const b = this.player.bays[id]
    if (b.tape && this.player.active === id && this.player.motion !== 'stop') { this.player.stop(); await ticker.wait(0.12) }
    if (id === 'W') this.walkman.openDoor()
    else if (!b.open) this.hifi.openDoor(id)
    this.keep(id)
  }

  /** Coge el casete de una puerta abierta. */
  async takeFrom(id: DeckId) {
    const i = this.inBay(id)
    if (!i || this.busy(id)) return null
    if (!this.player.bays[id].open) { await this.eject(id); await ticker.wait(0.3); if (i.reelAt !== id) return null }
    if (this.hand && this.hand !== i) void this.putAway(this.hand)
    const ok = this.claim(i)
    this.keep(id)
    this.player.remove(id)
    i.reelAt = 'moving'
    this.hand = i
    this.reset()
    this.foley.play('tapeOut')
    const seat = id === 'W' ? this.walkman.seat : this.hifi.seats[id]
    i.reel.feel(3, 0.95)
    await i.reel.dock(seat, new Matrix4().makeTranslation(0, id === 'W' ? 0 : 0.6, id === 'W' ? 0.6 : 0.08).multiply(i.facing === 'a' ? new Matrix4() : FLIP))
    if (!ok()) return i
    i.reel.feel(1.9, 0.85)
    i.reelAt = 'hand'
    i.reel.chase(this.loosePose)
    this.focus()
    return i
  }

  /** El casete vuelve a su caja, en la mano. Dice si llegó: otra orden puede habérselo llevado a mitad. */
  async intoCase(i: Item): Promise<boolean> {
    if (i.reelAt === 'case') return true
    const ok = this.claim(i)
    if (i.reelAt === 'A' || i.reelAt === 'B' || i.reelAt === 'W') { const id = i.reelAt; await this.eject(id); this.keep(id); this.player.remove(id) }
    this.reset()
    if (!this.hand || this.hand === i) this.hand = i
    i.boxAt = 'hand'
    i.box.feel(2, 0.9)
    i.box.chase(this.boxPose)
    i.obj.open = true
    this.foley.play('caseOpen', 0.7)
    i.reelAt = 'moving'
    i.reel.feel(1.9, 0.92)
    i.reel.chase((p, q) => { this.stage.rig.hand(p, 0.15, 0.1, 2.75); q.copy(this.stage.rig.quaternion); if (i.facing === 'b') q.multiply(flipQ) })
    this.focus()
    await ticker.until(() => i.obj.lidSpring.value > 1.9, 1)
    if (!ok()) return false
    i.reel.feel(2.8, 0.95)
    await i.reel.dock(i.obj.case, this.seated(i))
    if (!ok()) return false
    i.reelAt = 'case'
    this.foley.play('tapeIn', 0.6, 1.2)
    i.obj.open = false
    await ticker.wait(0.16)
    this.foley.play('caseClose')
    this.emit('hand')
    return ok()
  }

  /** A la estantería, a su hueco exacto. */
  async putAway(i: Item) {
    if (this.items.get(i.obj.tape.id) !== i) return
    if (i.reelAt === 'case' && i.obj.open) { i.obj.open = false; this.foley.play('caseClose') }
    if (i.reelAt !== 'case' && !(await this.intoCase(i))) return
    const ok = this.claim(i), id = i.obj.tape.id
    if (this.hand === i) { this.hand = null; this.focus() }
    i.boxAt = 'moving'
    this.shelf.reveal(id)
    i.box.feel(1.55, 0.95)
    i.box.chase((p, q) => { this.shelf.pose(id, p, q); p.x = clamp(p.x, -6.4, 1.2); p.z += 0.75 })
    await ticker.until(() => i.box.pos.value.distanceTo(i.box.pos.target) < 0.12, 2.4)
    if (!ok()) return
    i.box.feel(3, 1)
    i.box.chase((p, q) => { this.shelf.pose(id, p, q); p.x = clamp(p.x, -6.4, 1.2) })
    await ticker.until(() => i.box.pos.value.distanceTo(i.box.pos.target) < 0.02, 1)
    if (!ok()) return
    this.foley.play('shelfIn')
    this.shelf.out.delete(id)
    this.items.delete(id)
    i.obj.dispose()
    this.emit('settle')
  }

  private quick = false
  /** Todo seguido: de la balda a la música. */
  async playNow(id: string, to: DeckId = this.place.value === 'walkman' ? 'W' : 'A', at?: Spot) {
    this.quick = this.lib.settings.value.ritual === 'quick' || this.stage.rig.reduced
    try {
      const live = this.items.get(id), bay = live && (['A', 'B', 'W'] as const).find((k) => live.reelAt === k)
      if (bay) { this.go(bay === 'W' ? 'walkman' : 'deck'); return at ? this.cue(bay, at) : this.press(bay, 'play') }
      const i = live ?? (await this.take(id))
      if (!i || (i.reelAt === 'bench' && this.bench?.active)) return
      const run = i.run
      if (!this.quick) await ticker.wait(0.55)
      // en este rato puede haber acabado en la mesa o de vuelta en su balda
      if (this.items.get(id) !== i || i.run !== run) return
      // la canción está por la otra cara: se le da la vuelta antes de meterla
      if (at && at.side !== i.facing) {
        if (i.reelAt === 'case' && !(await this.takeOut(i, to))) return
        const mine = i.run
        await ticker.wait(this.quick ? 0.05 : 0.3)
        if (i.run !== mine) return
        i.facing = at.side; this.foley.play('handle')
        await ticker.wait(this.quick ? 0.1 : 0.45)
        if (i.run !== mine) return
      }
      await this.insert(i, to)
      if ((i.reelAt as string) !== to) return
      await ticker.wait(this.quick ? 0.05 : 0.3)
      if (at) { this.played(i.obj.tape); this.cue(to, at) } else this.press(to, 'play')
    } finally { this.quick = false }
  }

  /** Busca una canción de lo que hay puesto. Si está por detrás, la cinta sale, gira y vuelve a entrar. */
  cue(id: DeckId, at: Spot) {
    const p = this.player
    if (p.rec || !p.bays[id].tape) return
    if (this.turning) { if (this.busy(id)) this.turning.then = at; return }
    if (at.side === p.bays[id].side || at.side === p.bays[id].facing) this.shut(id)
    p.goto(at.side, at.n, id)
  }

  async flip(id?: DeckId, then: Spot | null = null) {
    const h = this.hand
    if (!id && h) {
      if (h.reelAt === 'hand') { h.facing = h.facing === 'a' ? 'b' : 'a'; this.foley.play('handle'); this.emit('hand') } else this.spin.yaw += Math.PI
      return
    }
    const bay = id ?? this.player.active
    if (!bay || !this.player.bays[bay].tape) return
    const i = this.inBay(bay)
    if (!i) return
    if (this.turning) { if (then && this.busy(bay)) this.turning.then = then; return }
    const mine = (this.turning = { id: bay, then }), playing = this.player.motion === 'play' || this.player.bays[bay].pos >= sideSeconds(i.obj.tape.length) - 1
    const done = await this.roll(i, bay)
    if (this.turning === mine) this.turning = null
    this.emit('hand')
    if (!done) return
    if (mine.then) return this.cue(bay, mine.then)
    if (!playing) return
    const b = this.player.bays[bay], end = used(b.tape!.sides[b.side])
    this.press(bay, 'play')
    // si cae en la zona sin grabar, rebobina sola hasta donde empieza la música
    if (end && b.pos > end) { await ticker.wait(0.2); this.player.seek(0, true) }
  }
  /** La cinta sale de su hueco, gira y vuelve a entrar. */
  private async roll(i: Item, bay: DeckId) {
    const k = this.brief ? 1.7 : 1
    await this.eject(bay)
    await ticker.wait(0.25 / k)
    if (i.reelAt !== bay) return false
    const ok = this.claim(i), seat = bay === 'W' ? this.walkman.seat : this.hifi.seats[bay], up = new Matrix4().makeTranslation(0, bay === 'W' ? 0 : 0.72, bay === 'W' ? 0.9 : 0.35)
    this.foley.play('tapeOut')
    i.reel.feel(2.6 * k, 0.95)
    await i.reel.dock(seat, up.clone().multiply(i.facing === 'a' ? new Matrix4() : FLIP))
    if (!ok()) return false
    this.foley.play('handle', 0.7)
    i.facing = i.facing === 'a' ? 'b' : 'a'
    const face = i.facing === 'a' ? new Matrix4() : FLIP
    await i.reel.dock(seat, up.multiply(face))
    if (!ok()) return false
    i.reel.feel(3.4 * k, 0.8)
    await i.reel.dock(seat, face)
    if (!ok()) return false
    this.foley.play('tapeIn')
    this.player.flipped(bay)
    await ticker.wait(0.15)
    return ok()
  }

  /** Clic en un aparato con un casete en la mano: se mete. Sin hueco dicho, en el primero que esté libre. */
  give(id?: DeckId) {
    if (!this.loose) return false
    const b = this.player.bays
    void this.insert(this.hand!, id ?? (!b.A.tape || b.B.tape ? 'A' : 'B'))
    return true
  }
  /** Clic en una puerta. */
  door(id: DeckId) { if (!this.give(id)) this.press(id, 'eject') }
  private shut(id: DeckId) { if (this.player.bays[id].open) { if (id === 'W') this.walkman.closeDoor(); else this.hifi.close(id) } }
  private played(x: Tape) { this.lib.patch(x.id, { plays: (this.lib.state(x.id).plays ?? 0) + 1, lastPlayed: Date.now() }) }

  /** Teclas del aparato, con las cortesías que tendría un equipo bien pensado. */
  press(id: DeckId, key: string) {
    const p = this.player, b = p.bays[id]
    if (this.busy(id)) return
    if (key === 'eject') { if (b.open) this.shut(id); else void this.eject(id); return }
    if (key === 'stop') { this.foley.play('solenoid', 0.5); p.stop(); this.keep(id); return }
    if (key === 'pause') { p.pause(); this.foley.play('latch', 0.5); return }
    if (!b.tape) {
      if (key !== 'play') return
      const i = this.hand
      if (this.loose && i) void this.insert(i, id).then(() => { if (i.reelAt === id) this.press(id, 'play') })
      else if (!b.open) void this.eject(id)
      return
    }
    this.shut(id)
    if (key === 'play') {
      if (p.rec) return
      if (p.active === id && p.motion === 'pause') { p.pause(); return }
      this.foley.play('solenoid', id === 'W' ? 0.45 : 1, id === 'W' ? 1.4 : 1)
      window.setTimeout(() => p.play(id), 90)
      this.played(b.tape)
    }
    if (key === 'ff' || key === 'rew') { this.foley.play('solenoid', 0.7); p.wind(key === 'ff' ? 1 : -1, id) }
  }

  /** Apunta dónde se quedó la cinta. */
  keep(id: DeckId) {
    const b = this.player.bays[id], it = this.inBay(id)
    if (!b.tape || !it) return
    it.wound = this.player.wound(b)
    it.facing = b.facing
    this.lib.patch(b.tape.id, { wound: { side: b.side, pos: Math.round(b.pos * 100) / 100 } })
  }
  private keepLoose(i: Item) { const L = sideSeconds(i.obj.tape.length); this.lib.patch(i.obj.tape.id, { wound: { side: i.facing, pos: i.facing === 'a' ? i.wound : L - i.wound } }) }

  /** Una cinta cambió de contenido o de aspecto: que se entere todo el que la tenga. */
  async sync(tape: Tape) {
    const i = this.items.get(tape.id)
    this.player.refresh(tape)
    this.shelf.refresh(tape.id)
    if (i) { i.wound = Math.min(i.wound, sideSeconds(tape.length)); await i.obj.retape(tape) }
  }

  // ————— gestos —————
  bind() {
    const { hands, shelf } = this, at = (p: Place) => () => this.place.value === p
    // cinta doble: el segundo clic puede caer donde ya no está la cinta
    hands.onAny = () => { if (this.taken.id && performance.now() - this.taken.at < 330) { const id = this.taken.id; this.taken.id = ''; void this.playNow(id) } }
    hands.onNothing = () => { if (this.hand && !this.bench?.active && performance.now() - this.taken.at > 500) { if (this.hand.reelAt === 'case') void this.putAway(this.hand) } }

    let scrolling = false, id0 = ''
    hands.add({
      pick: (ray) => { if (this.place.value !== 'shelf') return null; const h = shelf.pick(ray); return h ? { distance: h.distance, data: h.id } : shelf.inside(ray) ? { distance: 50, data: null } : null },
      when: () => this.place.value === 'shelf' && !this.hand, cursor: () => (shelf.hover ? 'pointer' : 'grab'),
      hover: (over, id) => { const n = over ? ((id as string) ?? null) : null; if (n && n !== shelf.hover) { this.foley.pan = this.pan(); this.foley.play('tick', 0.5) } shelf.hover = n },
      label: () => { const q = shelf.hover && this.lib.get(shelf.hover); return q ? `${q.title}${q.artist ? ' · ' + q.artist : ''}${q.missing ? ' · ' + t('toast.missing') : ''}` : null },
      down: (_g, id) => { id0 = (id as string) ?? ''; scrolling = false; shelf.velocity = 0 },
      drag: (g) => {
        if (!scrolling && id0 && Math.abs(g.ty) > 42 && Math.abs(g.ty) > Math.abs(g.tx) * 1.3) { const id = id0; id0 = ''; hands.drop(); void this.take(id); return }
        if (!scrolling && Math.abs(g.tx) > 6) { scrolling = true; shelf.dragging = true; shelf.hover = null }
        if (scrolling) shelf.nudge(-g.dx * this.perPixel(8.4 + 1.94))
      },
      up: (g, tap) => { shelf.dragging = false; if (scrolling) shelf.fling(-g.vx * this.perPixel(10.3)); else if (tap && id0) void this.take(id0); scrolling = false },
      wheel: (d) => { shelf.nudge(d * 0.0035); shelf.velocity = d * 0.02 }
    })
    hands.add({ on: shelf.indexMesh, when: at('shelf'), priority: 1, cursor: 'pointer', move: (g) => this.toMark(g), down: (g) => this.toMark(g) })
    hands.add({ pick: (ray) => (shelf.inside(ray) ? { distance: 22 } : null), when: () => ['room', 'deck', 'walkman'].includes(this.place.value) && !this.hand, label: () => t('go.shelf'), up: (_g, tap) => { if (tap) this.go('shelf') }, hover: (o) => { if (o) this.foley.play('tick', 0.4) } })

    // lo que se tiene en la mano
    const held = () => (this.hand && this.hand.boxAt === 'hand' ? this.hand.obj.case : this.nowhere)
    const looseMesh = () => (this.hand && this.hand.reelAt === 'hand' ? this.hand.obj.cassette : this.nowhere)
    const dyn = (get: () => Object3D, o: Parameters<Hands['add']>[0]) => hands.add(Object.defineProperty(o, 'on', { get }) as typeof o)
    dyn(held, {
      priority: 5, cursor: 'grab', when: () => !!this.hand && this.hand.boxAt === 'hand', label: () => t(this.hand?.obj.open ? 'act.close' : 'act.open'),
      down: () => this.grabSpin(), drag: (g) => this.turn(g), up: (g, tap) => { this.letGo(g); if (tap) this.toggleCase() }
    })
    dyn(() => (this.hand && this.hand.reelAt === 'case' && this.hand.obj.open ? this.hand.obj.cassette : this.nowhere), {
      priority: 6, cursor: 'pointer', when: () => !!this.hand && this.hand.boxAt === 'hand' && this.hand.obj.open, label: () => t('act.out'),
      up: (_g, tap) => { if (tap) void this.takeOut() }
    })
    dyn(looseMesh, {
      priority: 6, cursor: 'grab', when: () => !!this.hand && this.hand.reelAt === 'hand' && this.place.value !== 'bench', label: () => null,
      down: (g) => { if (g.button === 2) this.grabSpin(); else if (this.hand) { this.carry = { item: this.hand, near: null }; this.foley.play('handle', 0.6) } },
      drag: (g) => { if (this.carry) this.haul(this.carry.item); else this.turn(g) },
      up: (g, tap) => {
        const c = this.carry
        this.carry = null
        if (!c) return this.letGo(g)
        if (tap) { c.item.reel.chase(this.loosePose); void this.flip() }
        else if (c.near === 'case') void this.intoCase(c.item)
        else if (c.near) void this.insert(c.item, c.near)
        else { c.item.reel.feel(1.9, 0.85); c.item.reel.chase(this.loosePose) }
      },
      wheel: (d) => { this.spin.yaw += d * 0.003 }
    })
    // rebobinar con el lápiz
    let turn = 0
    for (const s of ['L', 'R'] as const) dyn(() => (this.hand?.reelAt === 'hand' ? this.hand.obj.hub(s) : this.nowhere), {
      priority: 8, cursor: 'none', when: () => !!this.hand && this.hand.reelAt === 'hand', label: () => null,
      hover: (o) => { this.pencilAt = o ? s : null },
      down: () => { turn = 0 },
      drag: (g) => {
        const i = this.hand
        if (!i) return
        const c = i.obj.hub(s).getWorldPosition(_v).project(this.stage.rig.camera), sx = ((c.x + 1) / 2) * innerWidth, sy = ((1 - c.y) / 2) * innerHeight
        const a0 = Math.atan2(g.y - g.dy - sy, g.x - g.dx - sx), a1 = Math.atan2(g.y - sy, g.x - sx)
        let d = a1 - a0
        if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI
        const L = sideSeconds(i.obj.tape.length), dir = i.facing === 'a' ? 1 : -1
        i.wound = clamp(i.wound - d * dir * 4.5, 0, L)
        turn += Math.abs(d)
        if (turn > 0.42) { turn = 0; this.foley.play('ratchet', 0.8) }
      },
      up: () => { if (this.hand) this.keepLoose(this.hand) }
    })
    // casetes dentro de puertas abiertas
    for (const id of ['A', 'B', 'W'] as const) dyn(() => this.inBay(id)?.obj.cassette ?? this.nowhere, {
      priority: 4, when: () => !!this.inBay(id) && this.player.bays[id].open && !this.loose && !this.busy(id) && this.place.value === (id === 'W' ? 'walkman' : 'deck'), label: () => t('act.out'), up: (_g, tap) => { if (tap) void this.takeFrom(id) }
    })
    // cajas aparcadas: un clic las trae de vuelta con su cinta
    for (const id of ['A', 'B', 'W'] as const) dyn(() => { const i = this.parked(id); return i ? i.obj.case : this.nowhere }, {
      when: () => !!this.parked(id) && ['deck', 'walkman', 'room'].includes(this.place.value), label: () => { const i = this.parked(id); return i ? `${i.obj.tape.title} · ${t('act.incase')}` : null },
      up: (_g, tap) => { const i = this.parked(id); if (tap && i) { if (this.hand && this.hand !== i) void this.putAway(this.hand); this.hand = i; void this.intoCase(i) } }
    })
  }
  private parked(id: DeckId) { for (const i of this.items.values()) if (i.boxAt === 'park' && i.reelAt === id) return i; if (id === 'A' && this.hand?.boxAt === 'park') return this.hand; return null }
  private nowhere = new Object3D()
  private perPixel(dist: number) { return (2 * dist * Math.tan((this.stage.rig.camera.fov * Math.PI) / 360)) / innerHeight }
  pan() { return clamp((this.hands.hint.value?.x ?? innerWidth / 2) / innerWidth * 2 - 1, -1, 1) }
  private toMark(g: Grab) { const m = this.shelf.markAt(g.ray); if (m) this.shelf.scrollToIndex(m.index) }

  /** Gira la caja un cuarto de vuelta con el teclado. */
  nudgeSpin(d: number) { this.spin.yaw += (d * Math.PI) / 2; this.foley.play('handle', 0.5) }
  private grabSpin() { this.spin.drag = true; this.spin.vy = this.spin.vp = 0 }
  private turn(g: Grab) { const s = this.spin; s.yaw += g.dx * 0.0085; s.pitch = clamp(s.pitch + g.dy * 0.0065, -1.35, 1.35) }
  private letGo(g: Grab) { const s = this.spin; s.drag = false; s.idle = 0; s.vy = g.vx * 0.0085; s.vp = g.vy * 0.0065 }

  /** Lleva el casete con el puntero y busca dónde encajarlo. */
  private haul(i: Item) {
    const w = this.place.value === 'walkman'
    const plane = w ? this.walkman.root.position : _p.set(0, 0, 1.15), hit = this.hands.onPlane(w ? _n.set(0, 0, 1).applyQuaternion(this.stage.rig.quaternion) : _n.set(0, 0, 1), plane, _v)
    if (!hit || !this.carry) return
    let best: DeckId | 'case' | null = null, bd = w ? 0.95 : 1.0
    for (const id of w ? (['W'] as const) : (['A', 'B'] as const)) {
      if (this.player.bays[id].tape) continue
      const s = (w ? this.walkman.seat : this.hifi.seats[id as 'A']).getWorldPosition(_s), d = Math.hypot(s.x - hit.x, s.y - hit.y)
      if (d < bd) { bd = d; best = id }
    }
    if (i.boxAt === 'park') { const d = Math.hypot(i.box.pos.value.x - hit.x, i.box.pos.value.y - hit.y); if (d < 0.75 && d < bd) best = 'case' }
    if (best !== this.carry.near) { this.carry.near = best; if (best) { this.foley.play('tick', 0.7); if (best !== 'case' && best !== 'W' && !this.player.bays[best].open) this.hifi.openDoor(best); if (best === 'W') this.walkman.openDoor() } }
    const to = hit.clone()
    if (best && best !== 'case') { const s = (w ? this.walkman.seat : this.hifi.seats[best as 'A']).getWorldPosition(_s); to.lerp(_p.set(s.x, s.y + (w ? 0 : 0.6), w ? s.z + 0.5 : 0.95), 0.62) }
    i.reel.feel(3.4, 0.9)
    i.reel.swing = 1
    i.reel.chase((p, q) => {
      p.copy(to)
      if (w && best) this.walkman.seat.getWorldQuaternion(q)
      else q.copy(this.stage.rig.quaternion).slerp(_q.identity(), best ? 0.9 : 0.4)
      if (i.facing === 'b') q.multiply(flipQ)
    })
  }

  private pencilAt: 'L' | 'R' | null = null

  // ————— latido —————
  update(dt: number) {
    const s = this.spin
    if (!s.drag) {
      s.yaw += s.vy * dt; s.pitch = clamp(s.pitch + s.vp * dt, -1.35, 1.35)
      s.vy *= Math.exp(-2.4 * dt); s.vp *= Math.exp(-3.4 * dt)
      s.idle += dt
      // al quedarse quieta, se asienta en la cara más cercana
      if (s.idle > 0.25 && Math.abs(s.vy) < 1.2) {
        const near = Math.round(s.yaw / (Math.PI / 2)) * (Math.PI / 2)
        if (Math.abs(s.yaw - near) < 0.42) s.yaw += (near - s.yaw) * damp(3.5, dt)
        if (Math.abs(s.pitch) < 0.6) s.pitch += -s.pitch * damp(2.2, dt)
      }
    }
    for (const i of this.items.values()) {
      const bay = i.reelAt === 'A' || i.reelAt === 'B' || i.reelAt === 'W' ? this.player.bays[i.reelAt] : null
      if (bay?.tape) i.wound = this.player.wound(bay)
      i.obj.wind(i.wound)
      i.obj.update(dt)
      i.box.step(dt)
      i.reel.step(dt)
    }
    const L = this.stage.light
    this.shelf.dim(1 - 0.5 * L.hush.value)
    this.stage.rig.hand(L.handPt.position, -1.1, 1.0, 1.2)
    // lápiz
    const h = this.hand, on = !!this.pencilAt && h?.reelAt === 'hand'
    this.pencil.visible = on
    if (on) {
      const hub = h!.obj.hub(this.pencilAt!)
      hub.getWorldPosition(this.pencil.position); hub.getWorldQuaternion(this.pencil.quaternion)
      if (h!.facing === 'b') this.pencil.quaternion.multiply(flipQ)
      this.pencil.quaternion.multiply(_q.setFromEuler(_e.set(0.22, 0.16, 0)))
    }
    this.saveAt += dt
    if (this.saveAt > 6) { this.saveAt = 0; const a = this.player.active; if (a && this.player.motion === 'play') this.keep(a) }
  }
}
const _q = new Quaternion(), _v = new Vector3(), _p = new Vector3(), _s = new Vector3(), _n = new Vector3(), _e = new Euler()

function makePencil() {
  const g = new Group(), y = new MeshStandardMaterial({ color: 0xe0a321, roughness: 0.4 }), w = new MeshStandardMaterial({ color: 0xd8b98a, roughness: 0.8 }), k = new MeshStandardMaterial({ color: 0x1c1b1b, roughness: 0.5 }), r = new MeshStandardMaterial({ color: 0xc9635a, roughness: 0.7 }), m = new MeshStandardMaterial({ color: 0xb8b8b4, metalness: 0.9, roughness: 0.35 })
  const add = (geo: CylinderGeometry, mat: MeshStandardMaterial, z: number) => { geo.rotateX(Math.PI / 2); const q = new Mesh(geo, mat); q.position.z = z; q.castShadow = true; g.add(q) }
  add(new CylinderGeometry(0.036, 0.036, 1.3, 6), y, 0.62); add(new CylinderGeometry(0.036, 0.009, 0.17, 12), w, -0.115); add(new CylinderGeometry(0.009, 0.001, 0.04, 10), k, -0.22)
  add(new CylinderGeometry(0.038, 0.038, 0.1, 16), m, 1.32); add(new CylinderGeometry(0.035, 0.036, 0.09, 16), r, 1.41)
  g.visible = false
  return g
}
