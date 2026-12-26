/** La mesa: la carátula se despliega sobre la plancha de corte y se dibuja encima de verdad. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Euler, Group, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, Quaternion, SRGBColorSpace, Vector3 } from 'three'
import type { Look, Piece, Surface } from '@shared/types'
import { Signal } from '../core/bus'
import type { Hands } from '../core/hands'
import { Spring, Spring3, clamp, ticker } from '../core/motion'
import type { House, Item } from '../house'
import { drawPiece, hitPiece, sizeOf, sticker, STICKERS } from '../tape/pieces'
import { CARD, LABEL, type G } from '../tape/print'
import { canvas, paperGrain } from '../world/textures'
import type { View } from '../world/camera'
import { VIEWS } from '../world/views'

export type Tool = 'hand' | 'marker' | 'pen' | 'chalk' | 'eraser' | 'sticker' | 'dymo' | 'text' | 'photo' | 'washi'
export interface Kit { tool: Tool; color: string; size: number; sheet: string; dymo: string; dymoColor: string; text: string; font: string; photo: { src: string; ratio: number } | null; cut: 'square' | 'round' | 'polaroid'; washi: string; pattern: number }


const CARD_AT = new Vector3(10.35, 0.034, 0.42), REEL_AT = new Vector3(11.62, 0.088, 0.34), BOX_AT = new Vector3(8.95, 0.1, 0.55)
const FLAT = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)
const FOCUS: Record<Surface | 'all', View> = {
  all: { ...VIEWS.bench, pos: [10.55, 4.1, 3.3], to: [10.55, 0, 0.38], fov: 35, sway: 0.12, blur: 0.12, fit: 4.9, exposure: 0.5 },
  card: { pos: [CARD_AT.x + 0.16, 2.42, CARD_AT.z + 0.62], to: [CARD_AT.x + 0.16, 0, CARD_AT.z + 0.16], fov: 34, sway: 0.03, blur: 0.1, fit: 1.9, exposure: 0.46 },
  labelA: { pos: [REEL_AT.x, 1.75, REEL_AT.z + 0.4], to: [REEL_AT.x, 0, REEL_AT.z + 0.08], fov: 34, sway: 0.03, blur: 0.1, fit: 1.5, exposure: 0.46 },
  labelB: { pos: [REEL_AT.x, 1.75, REEL_AT.z + 0.4], to: [REEL_AT.x, 0, REEL_AT.z + 0.08], fov: 34, sway: 0.03, blur: 0.1, fit: 1.5, exposure: 0.46 }
}

/** Carátula desplegable: tres paños con sus dobleces. */
class Sheet {
  readonly root = new Group()
  private front = new Group(); private flap = new Group()
  readonly fold = new Spring(1, 1.1, 0.95)
  readonly pos = new Spring3(CARD_AT, 1.3, 0.95)
  readonly meshes: Mesh[] = []
  readonly mat: MeshPhysicalMaterial
  constructor(map: CanvasTexture) {
    this.mat = new MeshPhysicalMaterial({ map, roughness: 0.62, bumpMap: paperGrain(), bumpScale: 0.12, clearcoat: 0.35, clearcoatRoughness: 0.45, side: 2 })
    const pane = (w: number, u0: number, u1: number, sign: number) => {
      const g = new BufferGeometry(), x0 = sign > 0 ? 0 : -w, x1 = sign > 0 ? w : 0, h = CARD.h / 200
      g.setAttribute('position', new BufferAttribute(new Float32Array([x0, 0, h, x1, 0, h, x1, 0, -h, x0, 0, -h]), 3))
      g.setAttribute('uv', new BufferAttribute(new Float32Array([u0, 0, u1, 0, u1, 1, u0, 1]), 2))
      g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals()
      const m = new Mesh(g, this.mat); m.castShadow = m.receiveShadow = true
      this.meshes.push(m)
      return m
    }
    const a = CARD.flap / CARD.w, b = (CARD.flap + CARD.spine) / CARD.w, sp = CARD.spine / 100
    const spine = pane(sp, a, b, 1)
    spine.position.x = -sp / 2
    this.front.add(pane(CARD.front / 100, b, 1, 1)); this.front.position.x = sp / 2
    this.flap.add(pane(CARD.flap / 100, 0, a, -1)); this.flap.position.x = -sp / 2
    this.root.add(spine, this.front, this.flap)
  }
  update(dt: number) {
    const f = this.fold.step(dt)
    this.front.rotation.z = -f * Math.PI * 0.5 - 0.012; this.flap.rotation.z = f * Math.PI * 0.5 + 0.02
    this.root.position.copy(this.pos.step(dt))
    this.root.position.y += Math.max(0, f) * 0.72
    this.root.position.x += -(CARD.w / 200 - CARD.flap / 100 - CARD.spine / 200)
  }
}

export class Bench {
  active = false
  item: Item | null = null
  readonly focus = new Signal<Surface | 'all'>('all')
  readonly kit = new Signal<Kit>({ tool: 'marker', color: '#1b1b1d', size: 1.6, sheet: 'smile', dymo: '', dymoColor: '#1b1b1d', text: '', font: 'marker', photo: null, cut: 'polaroid', washi: '#e76f51', pattern: 0 })
  readonly selected = new Signal<Piece | null>(null)
  /** Cambios de cualquier tipo: para refrescar los paneles. */
  readonly changed = new Signal(0)
  private sheet: Sheet | null = null
  private past: Look[] = []; private future: Look[] = []
  private live: { piece: Piece; base: HTMLCanvasElement | null; moved: boolean; ox: number; oy: number } | null = null
  private marker: Object3D
  private bands: MeshStandardMaterial
  private ghost: { mesh: Mesh; g: G; tex: CanvasTexture; key: string; w: number }
  private tip = new Vector3(); private tipOn = false; private down = false
  private lift = new Spring(0.05, 5, 1)
  private speed = 0
  private dirty = false
  private props: Object3D[] = []
  private hover: { s: Surface; x: number; y: number } | null = null

  constructor(private house: House, room: { get(n: string): Object3D }) {
    // rotulador que se coge
    this.marker = room.get('marker')
    this.marker.visible = false
    this.bands = new MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.45 })
    for (const n of ['marker_band', 'marker_end', 'marker_tip']) (room.get(n) as Mesh).material = this.bands
    // bote con rotuladores de colores
    const cap = room.get('markercap')
    cap.visible = false
    ;['#b3261e', '#1f5fa8', '#2e7d4f', '#e0a100', '#1b1b1d', '#c65a9c', '#f2efe6'].forEach((c, i) => {
      const m = this.marker.clone(true), k = cap.clone(true), a = (i / 7) * 6.28, mat = new MeshStandardMaterial({ color: c, roughness: 0.45 })
      m.traverse((o) => { if (['marker_band', 'marker_end', 'marker_tip'].includes(o.name)) (o as Mesh).material = mat })
      k.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).material = mat })
      m.position.set(0, 0, 0); k.position.set(0, -0.02, 0); k.visible = true
      const g = new Group(); g.add(m, k); m.visible = true
      // boca abajo dentro del bote, cada uno inclinado a su aire
      g.position.set(8.45 + Math.cos(a) * 0.15, 0.12, -1.7 + Math.sin(a) * 0.15)
      g.rotation.set(Math.sin(a) * 0.1, a, -Math.cos(a) * 0.1)
      g.traverse((o) => { o.castShadow = true })
      g.userData.color = c
      house.stage.scene.add(g)
      this.props.push(g)
    })
    // hoja de pegatinas
    const [c, g] = canvas(1000, 1400)
    g.fillStyle = '#f7f3e9'; g.fillRect(0, 0, 1000, 1400)
    const ids = Object.keys(STICKERS)
    ids.forEach((id, i) => { const s = STICKERS[id]; g.save(); g.translate(180 + (i % 3) * 320, 150 + Math.floor(i / 3) * 275); const k = Math.min(230 / s.w, 210 / s.h, 11); g.scale(k, k); sticker(g, id); g.restore() })
    const tx = new CanvasTexture(c); tx.colorSpace = SRGBColorSpace; tx.anisotropy = 8
    const sh = new Mesh(new PlaneGeometry(1, 1.4), new MeshPhysicalMaterial({ map: tx, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.2 }))
    sh.quaternion.setFromEuler(new Euler(-Math.PI / 2, 0, 0.14)); sh.position.set(12.92, 0.036, 0.62); sh.receiveShadow = true; sh.name = 'stickers'
    house.stage.scene.add(sh)
    this.stickerSheet = sh

    const [gc, gg] = canvas(512, 512), gt = new CanvasTexture(gc)
    gt.colorSpace = SRGBColorSpace
    const gm = new Mesh(new PlaneGeometry(1, 1), new MeshStandardMaterial({ map: gt, transparent: true, roughness: 0.55, depthWrite: false }))
    gm.visible = false; gm.renderOrder = 9
    house.stage.scene.add(gm)
    this.ghost = { mesh: gm, g: gg, tex: gt, key: '', w: 0 }
  }
  private stickerSheet: Mesh

  get look() { return this.item!.obj.look }
  private mm(s: Surface) { return s === 'card' ? [CARD.w, CARD.h] : [LABEL.w, LABEL.h] }

  // ————— poner y recoger —————
  open(i: Item) {
    if (this.item === i) return
    const h = this.house
    this.item = i
    this.active = true
    this.past = []; this.future = []
    h.hand = i
    i.run++
    i.obj.open = true
    h.foley.play('caseOpen')
    const from = i.obj.case.position.clone()
    this.sheet = new Sheet(i.obj.sheet('card').tex)
    this.sheet.pos.set(from); this.sheet.pos.target.copy(CARD_AT); this.sheet.fold.set(1)
    h.stage.scene.add(this.sheet.root)
    i.obj.bare = true
    i.boxAt = 'bench'
    i.box.feel(1.2, 0.95)
    void i.box.to(BOX_AT, FLAT.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), 0.12)))
    i.reelAt = 'bench'
    i.reel.feel(1.25, 0.9)
    void this.layReel()
    h.go('bench')
    this.see('all')
    void ticker.wait(0.35).then(() => { if (this.item === i && this.sheet) { this.sheet.fold.target = 0; h.foley.play('paper') } })
    void ticker.wait(0.8).then(() => { if (this.item === i) i.obj.open = false })
    this.changed.value++
  }
  private layReel() {
    const i = this.item!
    const q = FLAT.clone()
    if (i.facing === 'b') q.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI))
    return i.reel.to(REEL_AT, q).then(() => { if (this.item === i) this.house.foley.play('stick', 0.4) })
  }
  /** Mira una superficie de cerca, o la mesa entera. */
  see(s: Surface | 'all') {
    this.focus.value = s
    this.selected.value = null
    this.house.stage.rig.go(FOCUS[s])
    if (this.item && (s === 'labelA' || s === 'labelB')) {
      const f = s === 'labelA' ? 'a' : 'b'
      if (this.item.facing !== f) { this.item.facing = f; this.house.foley.play('handle'); void this.layReel() }
    }
    this.house.stage.rig.near = null
  }

  async leave() {
    const i = this.item, h = this.house
    if (!i || !this.sheet) return
    this.commit()
    this.active = false
    this.item = null
    this.marker.visible = this.ghost.mesh.visible = false
    this.focus.value = 'all'
    const sheet = this.sheet
    this.sheet = null
    sheet.fold.target = 1; h.foley.play('paper')
    if (h.place.value === 'bench') h.stage.rig.go(VIEWS.bench)
    const run = ++i.run
    i.obj.open = true
    i.boxAt = 'hand'
    const away = ticker.add((dt) => { sheet.pos.target.copy(i.obj.case.position); sheet.update(dt) })
    await ticker.wait(0.3)
    // si en este rato la has guardado o vuelto a abrir, manda eso
    if (i.run === run) void h.intoCase(i)
    await ticker.until(() => sheet.pos.value.distanceTo(i.obj.case.position) < 0.35, 1.3)
    away()
    sheet.root.removeFromParent(); sheet.mat.dispose()
    if (this.item !== i) i.obj.bare = false
    this.changed.value++
  }

  // ————— cambios con historia —————
  private commit() { this.live = null; this.down = false }
  apply(f: (l: Look) => Look, only?: Surface) {
    if (!this.item) return
    this.past.push(this.look); if (this.past.length > 80) this.past.shift()
    this.future = []
    this.put(f(structuredClone(this.look)), only)
  }
  private put(l: Look, only?: Surface) {
    const i = this.item!
    this.house.lib.setLook(i.obj.tape, l)
    void i.obj.restyle(l, only).then(() => this.house.shelf.refresh(i.obj.tape.id))
    if (this.selected.value) this.selected.value = Object.values(l.pieces).flat().find((p) => p!.id === this.selected.value!.id) ?? null
    this.changed.value++
  }
  get canUndo() { return this.past.length > 0 } get canRedo() { return this.future.length > 0 }
  undo() { const l = this.past.pop(); if (l) { this.future.push(this.look); this.put(l); this.house.foley.play('paper', 0.5) } }
  redo() { const l = this.future.pop(); if (l) { this.past.push(this.look); this.put(l); this.house.foley.play('paper', 0.5) } }
  reset() { this.apply((l) => ({ ...l, pieces: {} })) }
  /** Modifica la pieza elegida. */
  edit(f: (p: Piece) => Piece) {
    const sel = this.selected.value, s = this.surface
    if (!sel || !s) return
    this.apply((l) => ({ ...l, pieces: { ...l.pieces, [s]: (l.pieces[s] ?? []).map((p) => (p.id === sel.id ? f(p) : p)) } }), s)
  }
  toFront() { const sel = this.selected.value, s = this.surface; if (sel && s) this.apply((l) => ({ ...l, pieces: { ...l.pieces, [s]: [...(l.pieces[s] ?? []).filter((p) => p.id !== sel.id), sel] } }), s) }
  remove() { const sel = this.selected.value, s = this.surface; if (sel && s) { this.selected.value = null; this.house.foley.play('peel'); this.apply((l) => ({ ...l, pieces: { ...l.pieces, [s]: (l.pieces[s] ?? []).filter((p) => p.id !== sel.id) } }), s) } }
  private get surface(): Surface | null { return this.focus.value === 'all' ? null : this.focus.value }
  setKit(k: Partial<Kit>) { this.kit.value = { ...this.kit.value, ...k }; if (k.tool && k.tool !== 'hand') this.selected.value = null }

  // ————— manos a la obra —————
  bind(hands: Hands, t: (k: string) => string) {
    const on = () => this.active, zoomed = () => this.active && this.focus.value !== 'all', nowhere = new Object3D()
    const dyn = (get: () => Object3D | Object3D[], o: Parameters<Hands['add']>[0]) => hands.add(Object.defineProperty(o, 'on', { get }) as typeof o)
    const label = (n: 'labelA' | 'labelB') => this.item?.obj.cassette.getObjectByName(n) ?? nowhere
    // vista general: tocar algo te acerca
    dyn(() => this.sheet?.root ?? nowhere, { when: () => on() && !zoomed(), priority: 2, label: () => t('craft.card'), up: (_g, tap) => { if (tap) this.see('card') } })
    dyn(() => this.item?.obj.cassette ?? nowhere, { when: () => on() && !zoomed() && this.item?.reelAt === 'bench', priority: 2, label: () => t(this.item?.facing === 'b' ? 'craft.labelB' : 'craft.labelA'), up: (_g, tap) => { if (tap) this.see(this.item?.facing === 'b' ? 'labelB' : 'labelA') } })
    hands.add({ on: this.stickerSheet, when: () => this.house.place.value === 'bench' && on(), label: () => t('craft.stickers'), up: (g) => { const uv = g.hit?.uv; if (!uv) return; const id = Object.keys(STICKERS)[Math.floor(uv.x * 3) + Math.floor((1 - uv.y) * 5.1) * 3]; if (id) { this.house.foley.play('peel'); this.setKit({ tool: 'sticker', sheet: id }); if (!zoomed()) this.see('card') } } })
    for (const p of this.props) hands.add({ on: p, when: () => this.house.place.value === 'bench' && on(), label: () => t('craft.marker'), up: () => { this.house.foley.play('cap'); this.setKit({ tool: 'marker', color: p.userData.color as string }); if (!zoomed()) this.see('card') } })

    dyn(() => (this.focus.value === 'card' ? (this.sheet?.meshes ?? nowhere) : [label('labelA'), label('labelB')]), {
      when: zoomed, priority: 4, label: () => null, cursor: () => (this.kit.value.tool === 'hand' ? 'grab' : 'none'),
      hover: (o) => { this.tipOn = o; if (!o) this.hover = null },
      move: () => this.stroke(hands), down: (g) => this.begin(g.shift), up: () => this.end(),
      wheel: (d, g) => { const s = this.selected.value; if (!s || s.kind === 'ink') return; this.edit((p) => (p.kind === 'ink' ? p : g.shift ? { ...p, rot: p.rot + d * 0.0016 } : { ...p, scale: clamp(p.scale * Math.exp(-d * 0.0012), 0.3, 5) })) }
    })
    this.hands = hands
  }
  private hands!: Hands

  /** Punto del papel bajo el puntero, en milímetros. */
  private locate(): { s: Surface; x: number; y: number } | null {
    const s = this.surface
    if (!s) return null
    const flat = s === 'card' ? CARD_AT.y + 0.002 : REEL_AT.y + 0.045, p = this.hands.onPlane(_n.set(0, 1, 0), _v.set(0, flat, 0), this.tip)
    if (!p) return null
    if (s === 'card') return { s, x: (p.x - CARD_AT.x) * 100 + CARD.w / 2, y: (p.z - CARD_AT.z) * 100 + CARD.h / 2 }
    // etiqueta: su centro queda 6,2 mm por encima del centro del casete
    return { s, x: (p.x - REEL_AT.x) * 100 + LABEL.w / 2, y: (p.z - REEL_AT.z) * 100 + 6.2 + LABEL.h / 2 }
  }

  private begin(shift: boolean) {
    const at = this.locate(), k = this.kit.value
    if (!at || !this.item) return
    const [w, h] = this.mm(at.s)
    this.down = true
    const id = crypto.randomUUID().slice(0, 8), list = this.look.pieces[at.s] ?? []
    if (k.tool === 'hand') {
      const p = hitPiece(list, at.x, at.y)
      this.selected.value = p
      if (p) { this.live = { piece: structuredClone(p), base: null, moved: false, ox: at.x, oy: at.y }; this.house.foley.play('tick', 0.6) }
    } else if (k.tool === 'eraser') this.erase(at)
    else if (k.tool === 'marker' || k.tool === 'pen' || k.tool === 'chalk') {
      const size = k.tool === 'pen' ? Math.min(0.55, k.size * 0.4) : k.tool === 'chalk' ? k.size * 1.1 : k.size
      this.live = { piece: { id, kind: 'ink', tool: k.tool, color: k.color, size, pts: [at.x, at.y, 0.5] }, base: null, moved: false, ox: at.x, oy: at.y }
    } else {
      const c = { id, x: clamp(at.x, 0, w), y: clamp(at.y, 0, h), rot: shift ? 0 : (Math.random() - 0.5) * 0.16, scale: 1 }
      let p: Piece | null = null
      if (k.tool === 'sticker') p = { ...c, kind: 'sticker', sheet: k.sheet, rot: shift ? 0 : (Math.random() - 0.5) * 0.5 }
      if (k.tool === 'dymo' && k.dymo.trim()) p = { ...c, kind: 'dymo', text: k.dymo.trim(), color: k.dymoColor }
      if (k.tool === 'text' && k.text.trim()) p = { ...c, kind: 'text', text: k.text.trim(), font: k.font, color: k.color }
      if (k.tool === 'photo' && k.photo) p = { ...c, kind: 'photo', src: k.photo.src, ratio: k.photo.ratio, cut: k.cut }
      if (k.tool === 'washi') p = { ...c, kind: 'washi', color: k.washi, pattern: k.pattern, len: 34 }
      if (p) {
        const q = p
        this.house.foley.play(p.kind === 'dymo' ? 'punch' : 'stick')
        this.apply((l) => ({ ...l, pieces: { ...l.pieces, [at.s]: [...(l.pieces[at.s] ?? []), q] } }), p.kind === 'photo' ? undefined : at.s)
        this.selected.value = p
      }
    }
  }
  private erase(at: { s: Surface; x: number; y: number }) {
    const p = hitPiece(this.look.pieces[at.s] ?? [], at.x, at.y)
    if (p) { this.house.foley.play(p.kind === 'ink' ? 'paper' : 'peel', 0.7); this.apply((l) => ({ ...l, pieces: { ...l.pieces, [at.s]: (l.pieces[at.s] ?? []).filter((q) => q.id !== p.id) } }), at.s) }
  }

  private stroke(_h: Hands) {
    const at = this.locate(), L = this.live
    if (!at || !this.down) return
    if (this.kit.value.tool === 'eraser') return this.erase(at)
    if (!L) return
    const p = L.piece, sheet = this.item!.obj.sheet(at.s)
    if (p.kind === 'ink') {
      const n = p.pts.length, d = Math.hypot(at.x - p.pts[n - 3], at.y - p.pts[n - 2])
      if (d < 0.22) return
      this.speed = Math.min(1, this.speed * 0.6 + d * 0.16)
      // más rápido, trazo más fino
      p.pts.push(Math.round(at.x * 100) / 100, Math.round(at.y * 100) / 100, Math.round(clamp(1 - d * 0.16, 0.2, 1) * 100) / 100)
      // solo el tramo nuevo: el repintado completo espera a levantar la mano
      drawPiece(sheet.g, { ...p, pts: p.pts.slice(-6) }, this.item!.obj.pics)
      L.moved = true
      this.dirty = true
    } else {
      if (!L.base) {
        // copia de la hoja sin la pieza, para moverla sin repintar todo
        const all = this.look, rest = { ...all, pieces: { ...all.pieces, [at.s]: (all.pieces[at.s] ?? []).filter((q) => q.id !== p.id) } }
        this.item!.obj.preview(rest, at.s)
        const [c, g] = canvas(sheet.g.canvas.width, sheet.g.canvas.height)
        g.drawImage(sheet.g.canvas, 0, 0)
        L.base = c
        this.house.foley.play('peel', 0.7)
      }
      p.x += at.x - L.ox; p.y += at.y - L.oy
      L.ox = at.x; L.oy = at.y; L.moved = true
      sheet.g.setTransform(1, 0, 0, 1, 0, 0); sheet.g.clearRect(0, 0, L.base.width, L.base.height); sheet.g.drawImage(L.base, 0, 0)
      sheet.g.setTransform(sheet.k, 0, 0, sheet.k, 0, 0)
      drawPiece(sheet.g, p, this.item!.obj.pics)
      this.dirty = true
    }
  }
  private end() {
    const L = this.live, s = this.surface
    this.down = false
    this.live = null
    this.house.foley.setStroke(0)
    if (!L || !s) return
    const p = L.piece
    if (p.kind === 'ink') this.apply((l) => ({ ...l, pieces: { ...l.pieces, [s]: [...(l.pieces[s] ?? []), p] } }), s)
    else if (L.moved) { this.house.foley.play('stick'); this.apply((l) => ({ ...l, pieces: { ...l.pieces, [s]: (l.pieces[s] ?? []).map((q) => (q.id === p.id ? p : q)) } }), s) }
  }

  update(dt: number) {
    this.sheet?.update(dt)
    const tool = this.kit.value.tool, ink = tool === 'marker' || tool === 'pen' || tool === 'chalk' || tool === 'eraser', near = this.active && this.focus.value !== 'all' && this.tipOn
    this.hover = near ? this.locate() : null
    this.marker.visible = near && ink
    if (this.marker.visible) {
      this.lift.target = this.down ? 0 : 0.045
      const col = tool === 'eraser' ? '#e8a0a0' : this.kit.value.color, r = 0.55 + (tool === 'pen' ? -0.2 : 0)
      this.bands.color.set(col)
      this.marker.position.copy(this.tip); this.marker.position.y += this.lift.step(dt)
      this.marker.rotation.set(0.52, 0, -0.42)
      this.marker.scale.set(r, 0.62, r)
    }
    if (this.dirty) { this.dirty = false; const s = this.surface; if (s && this.item) this.item.obj.sheet(s).tex.needsUpdate = true }
    if (this.live?.piece.kind === 'ink') this.house.foley.setStroke(this.speed, tool === 'pen' || tool === 'chalk' ? tool : 'marker')
    this.speed *= Math.exp(-dt * 12)
    this.shadowPiece(near && !ink && tool !== 'hand' && !this.down)
  }

  /** La pieza que está a punto de pegarse flota sobre el papel. */
  private shadowPiece(show: boolean) {
    const k = this.kit.value, G = this.ghost, c = { id: 'ghost', x: 0, y: 0, rot: 0, scale: 1 }
    let p: Piece | null = null
    if (show) {
      if (k.tool === 'sticker') p = { ...c, kind: 'sticker', sheet: k.sheet }
      if (k.tool === 'dymo') p = { ...c, kind: 'dymo', text: k.dymo.trim() || 'TAPE', color: k.dymoColor }
      if (k.tool === 'text') p = { ...c, kind: 'text', text: k.text.trim() || '…', font: k.font, color: k.color }
      if (k.tool === 'photo' && k.photo) p = { ...c, kind: 'photo', src: k.photo.src, ratio: k.photo.ratio, cut: k.cut }
      if (k.tool === 'washi') p = { ...c, kind: 'washi', color: k.washi, pattern: k.pattern, len: 34 }
    }
    G.mesh.visible = !!p && !!this.hover
    if (!p || !this.hover) return
    const key = JSON.stringify(p)
    if (key !== G.key) {
      G.key = key
      const [w, h] = sizeOf(p), m = Math.max(w, h) + 5
      G.w = m / 100
      G.g.setTransform(1, 0, 0, 1, 0, 0); G.g.clearRect(0, 0, 512, 512); G.g.setTransform(512 / m, 0, 0, 512 / m, 256, 256)
      drawPiece(G.g, p, this.item?.obj.pics ?? new Map())
      G.tex.needsUpdate = true
    }
    G.mesh.scale.setScalar(G.w)
    G.mesh.position.set(this.tip.x, this.tip.y + 0.05, this.tip.z)
    G.mesh.quaternion.setFromEuler(_e.set(-Math.PI / 2 + 0.12, 0.06, 0))
  }
}
const _v = new Vector3(), _n = new Vector3(), _e = new Euler()
