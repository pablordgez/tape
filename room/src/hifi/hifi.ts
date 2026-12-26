/** El equipo de música: teclas con recorrido, puertas amortiguadas, agujas con inercia y altavoces que respiran. */
import { Box3, BoxGeometry, Color, Mesh, MeshBasicMaterial, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Vector3 } from 'three'
import type { Settings } from '@shared/types'
import type { Engine } from '../audio/engine'
import { Spring, clamp } from '../core/motion'
import type { Grab, Hands } from '../core/hands'
import type { Lighting } from '../world/lighting'
import { clearPlastic, material } from '../world/materials'
import type { Room } from '../world/room'
import type { Place } from '../world/views'
import type { Bay, DeckId, Player } from './player'
import { ampSilk, angleOf, deckSilk, keyIcon, meterFace } from './silk'
import { Vfd } from './vfd'

type Well = 'A' | 'B'
export type Knob = 'volume' | 'bass' | 'treble' | 'balance'
export const level = (k: Knob, v: number) => (k === 'volume' ? `${Math.round(v * 100)} %` : `${v > 0.04 ? '+' : ''}${Math.round(v * 10)}`)
const KEYS = { A: ['rew', 'play', 'ff', 'stop', 'pause', 'eject'], B: ['rec', 'rew', 'play', 'ff', 'stop', 'pause', 'eject'] } as const

export interface HifiEvents {
  door(id: Well): void
  /** Hay un casete suelto en la mano. */
  loose(): boolean
  /** Clic en el aparato: mete el casete de la mano, si lo hay. */
  give(): boolean
  /** Clic en un mando: se ajusta con calma en un panel. */
  tune(k: Knob, x: number, y: number): void
  key(id: Well, name: string, phase: 'down' | 'hold' | 'up'): void
  set(p: Partial<Settings>): void
}

export class Hifi {
  readonly doors: Record<Well, Spring> = { A: new Spring(0, 1.6, 0.55), B: new Spring(0, 1.6, 0.55) }
  /** Donde encaja el casete; se mueve con la puerta. */
  readonly seats: Record<Well, Object3D>
  readonly vfd: Vfd
  readonly power = new Spring(1, 1.5, 1)
  private keys = new Map<string, { obj: Object3D; s: Spring; z: number }>()
  private heads: Record<Well, { obj: Object3D; s: Spring; y: number }>
  private levers = new Map<string, { obj: Object3D; s: Spring; x: number }>()
  private knobs: { obj: Object3D; s: Spring; get: () => number }[] = []
  private needles: { obj: Object3D; s: Spring }[] = []
  private faces: MeshBasicMaterial[] = []
  private cones: { obj: Object3D; z: number }[]
  private domes: { obj: Object3D; z: number }[]
  private cone = new Spring(0, 14, 0.5)
  private fft = new Uint8Array(2048)
  private silk: { mesh: Mesh; repaint(): void }[]
  private spin = { AL: 0, AR: 0, BL: 0, BR: 0 }
  private iconInk: MeshBasicMaterial[] = []

  constructor(private room: Room, private player: Player, private engine: Engine, private light: Lighting, private settings: () => Settings, private ev: HifiEvents) {
    const deck = room.get('deck'), amp = room.get('amp')
    this.vfd = new Vfd(player, settings)
    this.vfd.mesh.position.set(0, 0.93, -0.018)
    deck.add(this.vfd.mesh)
    const ink = () => (settings().gear === 'black' ? '#cfcabd' : '#26231f')
    const ds = deckSilk(ink), as = ampSilk(ink)
    ds.mesh.position.set(0, 0.73, 0.0012); as.mesh.position.set(0, 0.74, 0.0012)
    deck.add(ds.mesh); amp.add(as.mesh)
    this.silk = [ds, as]

    const glass = () => clearPlastic({ opacity: 0.10, color: 0x9fb0ae, roughness: 0.05 })
    this.seats = {} as Record<Well, Object3D>
    this.heads = {} as Hifi['heads']
    for (const w of ['A', 'B'] as const) {
      const seat = new Object3D()
      seat.position.set(0, 0.44, -0.072)
      room.get('door' + w).add(seat)
      this.seats[w] = seat
      const g = room.mesh('doorglass' + w)
      g.material = glass() as unknown as MeshStandardMaterial
      g.renderOrder = 6
      // luz de cortesía dentro del hueco
      const strip = new Mesh(new BoxGeometry(0.9, 0.012, 0.012), new MeshBasicMaterial({ color: new Color(1.6, 1.15, 0.6) }))
      strip.position.set((w === 'A' ? -1.38 : 1.38), 1.325, -0.2)
      deck.add(strip)
      this.faces.push(strip.material)
      const h = room.get('head' + w)
      this.heads[w] = { obj: h, s: new Spring(0, 5, 0.6), y: h.position.y }
      for (const k of KEYS[w]) {
        const o = room.get(`key${w}_${k}`)
        const ic = new Mesh(new PlaneGeometry(0.13, 0.13), keyIcon(k, k === 'rec' ? 0xffe9e2 : 0x22201d))
        if (k !== 'rec') this.iconInk.push(ic.material as MeshBasicMaterial)
        ic.position.set(0, 0.0, 0.1285); ic.rotation.x = -0.133
        o.add(ic)
        this.keys.set(w + k, { obj: o, s: new Spring(0, 7, 0.62), z: o.position.z })
      }
    }
    for (const [n, i] of [['type', 0], ['rev', 1], ['mon', 2], ['dub', 3]] as const) { const o = room.get('lev_' + n); this.levers.set(n, { obj: o, s: new Spring(0, 7, 0.7), x: -0.48 + i * 0.32 }) }

    // vúmetros
    room.mesh('meter_glass').material = clearPlastic({ opacity: 0.05, color: 0xfff0d0, roughness: 0.03 }) as unknown as MeshStandardMaterial
    room.mesh('meter_glass').renderOrder = 5
    ;(['L', 'R'] as const).forEach((c, i) => {
      const x = -0.72 + (i ? 0.605 : -0.605)
      const f = new MeshBasicMaterial({ map: meterFace(c), color: new Color(1.25, 1.0, 0.72) })
      this.faces.push(f)
      const face = new Mesh(new PlaneGeometry(1.17, 0.731), f)
      face.position.set(x, 0.93, -0.074)
      const pivot = new Object3D()
      pivot.position.set(x, 0.93 - 0.3655 - 0.057, -0.05)
      const nd = new Mesh(new BoxGeometry(0.0062, 0.575, 0.003), new MeshStandardMaterial({ color: 0x0d0a08, roughness: 0.6 }))
      nd.position.y = 0.2875
      nd.castShadow = true
      pivot.add(nd)
      amp.add(face, pivot)
      this.needles.push({ obj: pivot, s: new Spring(-0.8, 1.55, 0.72) })
    })

    const k = (n: string, get: () => number) => { const obj = room.get(n); this.knobs.push({ obj, s: new Spring(0, 6, 0.85), get }); return obj }
    k('knob_vol', () => (settings().volume - 0.5) * 290)
    k('knob_bass', () => settings().bass * 135); k('knob_treble', () => settings().treble * 135); k('knob_bal', () => settings().balance * 135)
    this.cones = ['L', 'R'].map((s) => { const obj = room.get('spk_cone' + s); return { obj, z: obj.position.z } })
    this.domes = ['L', 'R'].map((s) => { const obj = room.get('spk_dome' + s); return { obj, z: obj.position.z } })
    // los botones del contador estorbaban a la pantalla: el contador vive dentro de ella
    for (const n of ['cresetA', 'cresetB']) room.get(n).visible = false
    this.finish()
  }

  /** Acabado del frontal: comparte material entre todo lo plateado del mueble. */
  finish() {
    const g = this.settings().gear, m = material('silver', 'furn') as MeshPhysicalMaterial, key = material('key', 'furn') as MeshStandardMaterial
    m.color.set(g === 'black' ? 0x1d1d20 : g === 'champagne' ? 0xd6bd90 : 0xc9c7c0)
    m.metalness = g === 'black' ? 0.55 : 0.9
    key.color.set(g === 'black' ? 0x35353a : g === 'champagne' ? 0xcdb68c : 0xb9b7b0)
    for (const i of this.iconInk) i.color.set(g === 'black' ? 0xd8d4c8 : 0x22201d)
    this.silk.forEach((s) => s.repaint())
  }

  /** Registra todo lo que se puede tocar. */
  bind(hands: Hands, place: () => Place, go: (p: Place) => void, foley: Engine['foley'], t: (k: string) => string) {
    const room = this.room, here = () => place() === 'deck', far = () => place() !== 'deck' && place() !== 'bench' && place() !== 'tv'
    hands.add({ on: [room.get('deck'), room.get('amp')], when: far, label: () => t(this.ev.loose() ? 'door.put' : 'go.deck'), up: (_g, tap) => { if (tap && !this.ev.give()) go('deck') }, hover: (o) => o && foley.play('tick', 0.4) })
    hands.add({ on: room.get('deck'), when: () => here() && this.ev.loose(), label: () => t('door.put'), up: (_g, tap) => { if (tap) this.ev.give() } })
    for (const w of ['A', 'B'] as const) for (const k of KEYS[w]) {
      const key = this.keys.get(w + k)!
      let timer = 0
      hands.add({
        on: key.obj, when: here, priority: 2, label: () => t('key.' + k),
        down: () => { key.s.target = 1; foley.play('keyDown'); this.pressed.add(w + k); this.ev.key(w, k, 'down'); timer = window.setTimeout(() => this.ev.key(w, k, 'hold'), 260) },
        up: () => { clearTimeout(timer); this.pressed.delete(w + k); this.ev.key(w, k, 'up'); if (!this.latched(w, k)) foley.play('keyUp', 0.6) }
      })
    }
    for (const w of ['A', 'B'] as const) {
      const b = () => this.player.bays[w]
      hands.add({
        on: [room.get('doorframe' + w), room.get('doorglass' + w)], when: here, priority: 2, label: () => t(this.ev.loose() ? 'door.put' : b().open ? 'door.close' : 'door.open'),
        up: (_g, tap) => { if (tap) this.ev.door(w) }
      })
    }
    const cycle = <T,>(list: readonly T[], v: T) => list[(list.indexOf(v) + 1) % list.length]
    const lever = (n: string, f: () => Partial<Settings>) => hands.add({ on: [room.get('lev_' + n), room.get('levslot_' + n)], when: here, priority: 2, label: () => t('lever.' + n), up: () => { foley.play('lever'); this.ev.set(f()) } })
    lever('type', () => ({ tapeType: cycle([1, 2, 4] as const, this.settings().tapeType) }))
    lever('rev', () => ({ reverse: cycle(['one', 'both', 'loop'] as const, this.settings().reverse) }))
    lever('mon', () => ({ tapeSound: !this.settings().tapeSound }))
    lever('dub', () => { this.fast = !this.fast; return {} })

    const knob = (n: string, key: Knob, reach: number) => {
      const obj = room.get(n), vol = key === 'volume', lo = vol ? 0 : -1, step = vol ? 0.01 : 0.1, size = new Box3().setFromObject(obj).getSize(new Vector3()).x / 2
      let raw = 0, held = false, spin: { x: number; y: number } | null = null
      const snap = (v: number) => Math.round(v / step) * step
      /** Lo que se gira se acumula aparte: así los topes de cada muesca no se tragan los gestos pequeños. */
      const by = (d: number) => {
        const now = this.settings()[key]
        if (Math.abs(snap(raw) - now) > 1e-3) raw = now
        raw = clamp(raw + d, lo, 1)
        const v = snap(raw), notch = vol ? 0.025 : 0.1
        if (Math.round(v / notch) !== Math.round(now / notch)) foley.play('detent', 0.5)
        if (Math.abs(v - now) > 1e-4) this.ev.set({ [key]: v })
      }
      hands.add({
        on: obj, when: here, priority: 3, cursor: 'grab', reach, live: true,
        label: () => `${t('knob.' + key)} ${level(key, this.settings()[key])}${held ? '' : ' · ' + t('knob.how')}`,
        down: (g) => {
          held = true; raw = this.settings()[key]
          // la rueda grande se gira por el borde, como la de verdad; por el centro, y en las pequeñas, basta con deslizar
          const c = hands.onScreen(obj), e = hands.onScreen(obj, size)
          spin = vol && Math.hypot(g.x - c.x, g.y - c.y) > Math.hypot(e.x - c.x, e.y - c.y) * 0.42 ? c : null
        },
        drag: (g: Grab) => {
          if (spin) {
            const a = Math.atan2(g.y - spin.y, g.x - spin.x) - Math.atan2(g.y - g.dy - spin.y, g.x - g.dx - spin.x)
            by((Math.atan2(Math.sin(a), Math.cos(a)) * 180) / Math.PI / 290)
          } else by(((Math.abs(g.dx) > Math.abs(g.dy) ? g.dx : -g.dy) / (g.shift ? 640 : 190)) * (1 - lo))
        },
        up: (_g, tap) => { held = false; if (tap) { const c = hands.onScreen(obj), e = hands.onScreen(obj, size); this.ev.tune(key, c.x, c.y - Math.hypot(e.x - c.x, e.y - c.y)) } },
        double: () => { if (!vol) this.ev.set({ [key]: 0 }) },
        wheel: (d) => by((-d / 100) * (vol ? 0.04 : 0.1))
      })
    }
    knob('knob_vol', 'volume', 12); knob('knob_bass', 'bass', 24); knob('knob_treble', 'treble', 24); knob('knob_bal', 'balance', 24)
    hands.add({ on: room.get('amp_power'), when: here, priority: 2, label: () => t(this.power.target ? 'power.off' : 'power.on'), up: () => { foley.play('channel', 0.8); this.setPower(!this.power.target) } })
  }

  fast = false
  setPower(on: boolean) { this.power.target = on ? 1 : 0; if (!on && this.player.motion !== 'stop' && this.player.active !== 'W') this.player.stop() }

  openDoor(w: Well) { this.doors[w].target = 1; this.player.bays[w].open = true; this.engine.foley.play('doorOpen') }
  close(w: Well) { if (!this.doors[w].target) return; this.doors[w].target = 0; this.player.bays[w].open = false; this.engine.foley.play('doorClose') }

  private latched(w: Well, k: string) {
    const p = this.player, on = p.active === w, m = p.motion
    if (p.rec) return w === 'B' ? k === 'rec' || k === 'play' : k === 'play'
    if (!on) return false
    if (k === 'play') return m === 'play' || m === 'pause' || m === 'cue' || m === 'review'
    if (k === 'pause') return m === 'pause'
    if (k === 'ff') return m === 'ff' || m === 'cue'
    if (k === 'rew') return m === 'rew' || m === 'review'
    return false
  }
  /** Teclas que se están apretando ahora mismo. */
  readonly pressed = new Set<string>()

  update(dt: number) {
    const s = this.settings(), p = this.player, on = this.power.step(dt)
    for (const w of ['A', 'B'] as const) {
      const d = this.doors[w].step(dt)
      this.room.get('door' + w).rotation.x = Math.max(0, d) * 0.46
      const h = this.heads[w], run = (p.active === w && ['play', 'cue', 'review'].includes(p.motion)) || (w === 'B' && !!p.rec)
      h.s.target = run ? 1 : 0
      h.obj.position.y = h.y + h.s.step(dt) * 0.055
      this.reels(w, p.bays[w])
    }
    for (const [id, k] of this.keys) {
      if (!this.pressed.has(id)) k.s.target = this.latched(id[0] as Well, id.slice(1)) ? 0.72 : 0
      else k.s.target = 1
      k.obj.position.z = k.z - Math.max(-0.05, k.s.step(dt)) * 0.095
    }
    const lv: Record<string, number> = { type: { 1: -1, 2: 0, 4: 1 }[s.tapeType], rev: { one: -1, both: 0, loop: 1 }[s.reverse], mon: s.tapeSound ? 1 : -1, dub: this.fast ? 1 : -1 }
    for (const [n, l] of this.levers) { l.s.target = lv[n]; l.obj.position.x = l.x + l.s.step(dt) * 0.063 }
    for (const k of this.knobs) { k.s.target = k.get(); k.obj.rotation.z = (-k.s.step(dt) * Math.PI) / 180 }

    const { l, r } = p.motion === 'stop' ? { l: 0, r: 0 } : this.engine.level
    ;[l, r].forEach((v, i) => {
      const n = this.needles[i], vu = v > 1e-5 ? 20 * Math.log10(v) + 15 : -60
      n.s.target = on > 0.5 ? angleOf(vu) : angleOf(-60)
      n.obj.rotation.z = -clamp(n.s.step(dt), -0.83, 0.82)
    })
    const glow = clamp(on)
    this.faces.forEach((f, i) => f.color.setRGB(...(i < 2 ? [1.6 * glow, 1.15 * glow, 0.6 * glow] : [0.16 + 1.15 * glow, 0.12 + 0.9 * glow, 0.08 + 0.62 * glow]) as [number, number, number]))
    this.light.meterGlow.setRGB(1 * glow, 0.72 * glow, 0.4 * glow)
    this.vfd.on = glow
    this.vfd.update(dt, l, r)

    // conos: la energía grave empuja el papel
    const wm = p.active === 'W'
    this.engine.left.getByteFrequencyData(this.fft)
    let e = 0
    for (let i = 2; i < 12; i++) e += this.fft[i]
    const push = wm || p.motion === 'stop' ? 0 : ((e / 10 / 255) ** 3) * s.volume * 1.5
    this.cone.target = push
    const z = this.cone.step(dt), wob = push * Math.sin(performance.now() * 0.29) * 0.4
    for (const c of this.cones) c.obj.position.z = c.z + (z + wob) * 0.045
    for (const c of this.domes) c.obj.position.z = c.z + push * 0.004
  }

  /** Los ejes giran solidarios con los carretes del casete. */
  private reels(w: Well, b: Bay) {
    const t = this.hubAngle?.(b.id)
    for (const s of ['L', 'R'] as const) {
      const o = this.room.get('spindle' + w + s)
      if (t) this.spin[(w + s) as 'AL'] = s === 'L' ? t.l : t.r
      o.rotation.z = this.spin[(w + s) as 'AL']
    }
  }
  hubAngle: ((id: DeckId) => { l: number; r: number } | null) | null = null
}
