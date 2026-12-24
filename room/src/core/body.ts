import { Matrix4, Object3D, Quaternion, Vector3 } from 'three'
import { Spring3, SpringQ } from './motion'

const _p = new Vector3(), _q = new Quaternion(), _s = new Vector3(), _m = new Matrix4()

/** Algo que se coge y se deja. Vive siempre en coordenadas de la escena y persigue un destino,
 *  que puede ser fijo, móvil (la mano) o solidario con otro objeto (el casete en su caja). */
export class Body {
  readonly pos = new Spring3(undefined, 1.9, 0.86)
  readonly rot = new SpringQ(1.7, 0.82)
  /** Destino vivo: se evalúa en cada fotograma. */
  private follow: ((p: Vector3, q: Quaternion) => void) | null = null
  private anchor: { to: Object3D; offset: Matrix4; locked: boolean } | null = null
  private landed: (() => void) | null = null
  /** Balanceo por inercia al moverlo rápido. */
  swing = 0

  /** Con movimiento reducido todo llega casi al instante, sin rebotes. */
  static brisk = false

  constructor(readonly obj: Object3D) { obj.matrixAutoUpdate = true }

  place(p: Vector3, q: Quaternion) { this.pos.set(p); this.rot.set(q); this.sync() }
  feel(freq: number, ratio = 0.86) { this.pos.freq = freq; this.pos.ratio = ratio; this.rot.freq = freq * 0.92; this.rot.ratio = ratio }

  to(p: Vector3, q: Quaternion) { this.release(); this.pos.target.copy(p); this.rot.target.copy(q); return this.arrive() }
  chase(f: (p: Vector3, q: Quaternion) => void) { this.release(); this.follow = f }

  /** Viaja hasta encajar en `to` y a partir de ahí se mueve con él. */
  dock(to: Object3D, offset = new Matrix4(), instant = false) {
    this.release()
    this.anchor = { to, offset, locked: instant }
    if (instant) this.step(0)
    return instant ? Promise.resolve() : this.arrive()
  }
  get docked() { return !!this.anchor?.locked }
  get anchorObject() { return this.anchor?.to ?? null }

  private release() { this.follow = null; this.anchor = null; const l = this.landed; this.landed = null; l?.() }
  private arrive() { return new Promise<void>((r) => { this.landed = r }) }

  step(dt: number) {
    if (Body.brisk) dt *= 5
    if (this.anchor) {
      this.anchor.to.updateWorldMatrix(true, false)
      _m.multiplyMatrices(this.anchor.to.matrixWorld, this.anchor.offset).decompose(_p, _q, _s)
      if (this.anchor.locked) { this.pos.set(_p); this.rot.set(_q); this.sync(); return }
      this.pos.target.copy(_p); this.rot.target.copy(_q)
    } else if (this.follow) this.follow(this.pos.target, this.rot.target)
    this.pos.step(dt); this.rot.step(dt)
    const d = this.pos.value.distanceTo(this.pos.target), a = this.rot.value.angleTo(this.rot.target), v = this.pos.velocity.length()
    if (d < 0.012 && a < 0.03 && v < 0.5) {
      if (this.anchor) this.anchor.locked = true
      const l = this.landed
      this.landed = null
      l?.()
    }
    this.sync()
  }
  private sync() {
    this.obj.position.copy(this.pos.value)
    this.obj.quaternion.copy(this.rot.value)
    if (this.swing && !Body.brisk) {
      // el objeto se queda un poco atrás respecto a la mano
      const v = this.pos.velocity
      _q.setFromAxisAngle(_p.set(-v.y * 0.4 - v.z, 0, 0).add(_s.set(0, v.x, -v.x * 0.5)).normalize(), Math.min(0.5, v.length() * 0.018 * this.swing))
      this.obj.quaternion.premultiply(_q)
    }
  }
}
