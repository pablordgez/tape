/** Las manos: traduce ratón, lápiz o dedo a coger, girar, pulsar y arrastrar cosas del cuarto. */
import { Object3D, PerspectiveCamera, Raycaster, Vector2, Vector3, type Intersection } from 'three'
import { Signal } from './bus'

export interface Grab {
  x: number; y: number
  /** Desde el último movimiento, en píxeles. */
  dx: number; dy: number
  /** Desde que se pulsó. */
  tx: number; ty: number
  /** Coordenadas normalizadas -1..1. */
  nx: number; ny: number
  ray: Raycaster['ray']
  hit: Intersection | null
  pressure: number
  button: number
  shift: boolean
  /** Píxeles por segundo al soltar. */
  vx: number; vy: number
}
export interface Touch {
  /** Qué se puede tocar. Vacío si usa `pick`. */
  on?: Object3D | Object3D[]
  pick?: (ray: Raycaster['ray']) => { distance: number; data?: unknown } | null
  when?: () => boolean
  label?: () => string | null
  cursor?: string | (() => string)
  hover?: (over: boolean, data?: unknown) => void
  move?: (g: Grab, data?: unknown) => void
  down?: (g: Grab, data?: unknown) => void
  drag?: (g: Grab) => void
  /** `tap` es cierto si no llegó a arrastrarse. */
  up?: (g: Grab, tap: boolean) => void
  double?: (g: Grab) => void
  wheel?: (d: number, g: Grab) => void
  /** Desempate cuando varias cosas se solapan: mayor gana. A partir de 2 son mandos pequeños, y basta con pasar cerca. */
  priority?: number
  /** Hasta cuántos píxeles de lejos se coge un mando pequeño. */
  reach?: number
  /** La etiqueta sigue al día mientras se arrastra. */
  live?: boolean
}

export class Hands {
  private touches = new Set<Touch>()
  private caster = new Raycaster()
  private ptr = new Vector2(9, 9)
  private over: { t: Touch; data?: unknown; hit: Intersection | null } | null = null
  private held: { t: Touch; id: number; sx: number; sy: number; lx: number; ly: number; tap: boolean; t0: number; hit: Intersection | null; trail: { x: number; y: number; t: number }[]; button: number } | null = null
  private dirty = false
  private last = { t: 0, x: 0, y: 0, touch: null as Touch | null }
  private g: Grab
  readonly hint = new Signal<{ text: string; x: number; y: number } | null>(null)
  /** Clic en el vacío. */
  onNothing: (() => void) | null = null
  onAny: (() => void) | null = null
  enabled = true

  constructor(private el: HTMLElement, private cam: PerspectiveCamera) {
    this.g = { x: 0, y: 0, dx: 0, dy: 0, tx: 0, ty: 0, nx: 0, ny: 0, ray: this.caster.ray, hit: null, pressure: 0.5, button: 0, shift: false, vx: 0, vy: 0 }
    el.addEventListener('pointermove', (e) => this.moved(e))
    el.addEventListener('pointerdown', (e) => this.pressed(e))
    el.addEventListener('pointerup', (e) => this.released(e))
    el.addEventListener('pointercancel', (e) => this.released(e))
    el.addEventListener('pointerleave', () => { if (!this.held) { this.ptr.set(9, 9); this.setOver(null) } })
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('wheel', (e) => { e.preventDefault(); this.fill(e); this.find(); const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY; const w = (this.held?.t.wheel ? this.held.t : this.wheelTarget()); w?.wheel?.(e.deltaMode ? d * 33 : d, this.g) }, { passive: false })
  }

  add(t: Touch) { this.touches.add(t); return () => { this.touches.delete(t); if (this.over?.t === t) this.setOver(null); if (this.held?.t === t) this.held = null } }
  get grabbing() { return !!this.held }
  /** Suelta lo que tuviera cogido sin contar como clic. */
  drop() { if (this.held) { const h = this.held; this.held = null; h.t.up?.(this.g, false) } }

  private fill(e: PointerEvent | WheelEvent) {
    const r = this.el.getBoundingClientRect(), g = this.g
    g.x = e.clientX; g.y = e.clientY
    g.nx = ((e.clientX - r.left) / r.width) * 2 - 1; g.ny = 1 - ((e.clientY - r.top) / r.height) * 2
    g.shift = e.shiftKey
    if ('pressure' in e) g.pressure = e.pointerType === 'mouse' ? 0.5 : e.pressure || 0.5
    this.ptr.set(g.nx, g.ny)
    this.caster.setFromCamera(this.ptr, this.cam)
  }

  private hits(filter?: (t: Touch) => boolean) {
    const out: { t: Touch; d: number; data?: unknown; hit: Intersection | null }[] = []
    for (const t of this.touches) {
      if ((t.when && !t.when()) || (filter && !filter(t))) continue
      if (t.pick) { const p = t.pick(this.caster.ray); if (p) out.push({ t, d: p.distance, data: p.data, hit: null }) }
      else if (t.on) {
        const objs = Array.isArray(t.on) ? t.on : [t.on]
        const h = this.caster.intersectObjects(objs.filter((o) => shown(o)), true)[0]
        if (h) out.push({ t, d: h.distance, hit: h })
      }
    }
    return out.sort((a, b) => (b.t.priority ?? 0) - (a.t.priority ?? 0) || a.d - b.d)
  }
  /** Un mando pequeño cuenta aunque el puntero le pase rozando: tantea en anillo, de cerca a lejos. */
  private near() {
    const w = this.el.clientWidth || 1, h = this.el.clientHeight || 1, small = (t: Touch) => (t.priority ?? 0) >= 2 && !!t.on
    if (![...this.touches].some((t) => small(t) && (!t.when || t.when()))) return null
    let got: ReturnType<Hands['hits']>[number] | null = null
    for (const r of [6, 12, 18, 24]) {
      // entre dos vecinos gana el que ocupa más anillo, que es el que está más cerca
      const votes = new Map<Touch, number>()
      let top = 0
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4
        this.caster.setFromCamera(_p.set(this.ptr.x + (Math.cos(a) * r * 2) / w, this.ptr.y + (Math.sin(a) * r * 2) / h), this.cam)
        const q = this.hits((t) => small(t) && r <= (t.reach ?? 12))[0]
        if (!q) continue
        const n = (votes.get(q.t) ?? 0) + 1
        votes.set(q.t, n)
        if (n > top) { top = n; got = q }
      }
      if (got) break
    }
    this.caster.setFromCamera(this.ptr, this.cam)
    return got
  }
  private find() {
    if (!this.enabled || Math.abs(this.ptr.x) > 1.2) return this.setOver(null)
    let h: ReturnType<Hands['hits']>[number] | null = this.hits()[0] ?? null
    if ((h?.t.priority ?? 0) < 2) h = this.near() ?? h
    this.setOver(h ? { t: h.t, data: h.data, hit: h.hit } : null)
  }
  private wheelTarget() { return this.over?.t.wheel ? this.over.t : this.hits((t) => !!t.wheel)[0]?.t }

  private setOver(o: { t: Touch; data?: unknown; hit: Intersection | null } | null) {
    const was = this.over
    if (was?.t !== o?.t || was?.data !== o?.data) { was?.t.hover?.(false, was.data); this.over = o; o?.t.hover?.(true, o.data) } else this.over = o
    const c = o?.t.cursor
    this.el.style.cursor = o ? (typeof c === 'function' ? c() : (c ?? 'pointer')) : 'default'
    this.tell(o?.t)
  }
  private tell(t?: Touch) { const text = t?.label?.() ?? null; this.hint.value = text ? { text, x: this.g.x, y: this.g.y } : null }

  private moved(e: PointerEvent) {
    this.fill(e)
    const h = this.held
    if (!h) { this.dirty = true; return }
    if (e.pointerId !== h.id) return
    const g = this.g
    // el lápiz manda más puntos de los que caben en un fotograma: que no se pierda ninguno
    const list = h.t.move && e.getCoalescedEvents ? e.getCoalescedEvents() : [e]
    for (const c of list.length ? list : [e]) {
      this.fill(c)
      g.dx = c.clientX - h.lx; g.dy = c.clientY - h.ly; g.tx = c.clientX - h.sx; g.ty = c.clientY - h.sy
      h.lx = c.clientX; h.ly = c.clientY
      if (Math.hypot(g.tx, g.ty) > (performance.now() - h.t0 < 160 ? 12 : 7)) h.tap = false
      g.hit = h.hit
      h.t.move?.(g)
    }
    h.trail.push({ x: g.x, y: g.y, t: performance.now() })
    if (h.trail.length > 8) h.trail.shift()
    if (!h.tap || h.t.move) h.t.drag?.(g)
    if (h.t.live) this.tell(h.t)
  }

  private pressed(e: PointerEvent) {
    this.onAny?.()
    if (this.held || e.button > 2) return
    this.fill(e)
    this.find()
    const o = this.over
    if (!o) { if (this.enabled && e.button === 0) this.onNothing?.(); return }
    this.el.setPointerCapture(e.pointerId)
    const g = this.g
    g.dx = g.dy = g.tx = g.ty = 0; g.hit = o.hit; g.button = e.button
    this.held = { t: o.t, id: e.pointerId, sx: e.clientX, sy: e.clientY, lx: e.clientX, ly: e.clientY, tap: true, t0: performance.now(), hit: o.hit, trail: [], button: e.button }
    const c = o.t.cursor
    if ((typeof c === 'function' ? c() : c) === 'grab') this.el.style.cursor = 'grabbing'
    o.t.down?.(g, o.data)
  }
  private released(e: PointerEvent) {
    const h = this.held
    if (!h || e.pointerId !== h.id) return
    this.fill(e)
    this.held = null
    const g = this.g, now = performance.now(), a = h.trail.find((p) => now - p.t < 90)
    g.hit = h.hit
    g.vx = a && now > a.t ? ((g.x - a.x) / (now - a.t)) * 1000 : 0
    g.vy = a && now > a.t ? ((g.y - a.y) / (now - a.t)) * 1000 : 0
    const dbl = h.tap && this.last.touch === h.t && now - this.last.t < 330 && Math.hypot(g.x - this.last.x, g.y - this.last.y) < 12
    this.last = { t: dbl ? 0 : now, x: g.x, y: g.y, touch: h.tap ? h.t : null }
    h.t.up?.(g, h.tap && e.type !== 'pointercancel')
    if (dbl) h.t.double?.(g)
    this.dirty = true
  }

  /** Una comprobación por fotograma como mucho, también si lo que se movió fue la cámara. */
  update(cameraMoving: boolean) {
    if (this.held || (!this.dirty && !cameraMoving)) return
    this.dirty = false
    this.caster.setFromCamera(this.ptr, this.cam)
    this.find()
  }
  refresh() { this.dirty = true }

  /** Dónde cae en pantalla el centro de algo, o un punto a `r` de su lado. */
  onScreen(o: Object3D, r = 0) { const p = o.getWorldPosition(_v); p.x += r; p.project(this.cam); const b = this.el.getBoundingClientRect(); return { x: b.left + ((p.x + 1) / 2) * b.width, y: b.top + ((1 - p.y) / 2) * b.height } }

  /** Punto del rayo actual sobre un plano. */
  onPlane(n: Vector3, p: Vector3, out = new Vector3()) {
    const r = this.caster.ray, d = r.direction.dot(n)
    if (Math.abs(d) < 1e-5) return null
    const t = _v.subVectors(p, r.origin).dot(n) / d
    return t > 0 ? out.copy(r.origin).addScaledVector(r.direction, t) : null
  }
}
const _v = new Vector3(), _p = new Vector2()
function shown(o: Object3D | null) { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true }
