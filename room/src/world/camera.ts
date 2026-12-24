import { PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { Spring, Spring3, clamp, damp } from '../core/motion'

export interface View {
  pos: [number, number, number]
  to: [number, number, number]
  fov: number
  /** Cuánto acompaña la cámara al ratón. */
  sway?: number
  /** Distancia de enfoque; por defecto, hasta `to`. */
  focus?: number
  /** Desenfoque de fondo 0..1. */
  blur?: number
  /** Anchura mínima (en unidades) que debe caber en el plano de `to`, para ventanas estrechas. */
  fit?: number
  /** Exposición: bajo el flexo hay que cerrar el diafragma. */
  exposure?: number
}

/** Cámara al hombro: viaja entre vistas con muelles, se aparta en los trayectos largos y respira un poco. */
export class CameraRig {
  readonly camera = new PerspectiveCamera(35, 1, 0.12, 90)
  private pos = new Spring3(undefined, 0.62, 1)
  private to = new Spring3(undefined, 0.74, 1)
  private fov = new Spring(35, 0.7, 1)
  readonly focus = new Spring(15, 1.1, 1)
  readonly blur = new Spring(0, 1.2, 1)
  readonly exposure = new Spring(1, 0.8, 1)
  private pull = new Spring(0, 0.9, 1)
  /** Descentra la imagen (en medias pantallas) para dejar sitio a un panel. */
  readonly shift = new Spring(0, 1.1, 1)
  private shown = 0
  private mouse = { x: 0, y: 0, sx: 0, sy: 0 }
  view!: View
  /** Desplazamientos que suman otros sistemas (arrastrar la estantería, etc.). */
  readonly offset = new Vector3()
  /** Enfoque prestado: mientras haya algo en la mano, el fondo se desenfoca. */
  near: { dist: number; blur: number } | null = null
  reduced = false
  speed = 1

  go(v: View, instant = false) {
    const from = this.to.target.clone()
    this.view = v
    this.pos.target.fromArray(v.pos)
    this.to.target.fromArray(v.to)
    this.fov.target = v.fov
    this.focus.target = v.focus ?? this.pos.target.distanceTo(this.to.target)
    this.blur.target = v.blur ?? 0
    this.exposure.target = v.exposure ?? 1
    if (instant || this.reduced) {
      this.pos.set(this.pos.target.clone()); this.to.set(this.to.target.clone()); this.fov.set(v.fov)
      this.focus.set(this.focus.target); this.blur.set(this.blur.target); this.exposure.set(this.exposure.target)
    } else {
      // en trayectos largos, retrocede un paso para que se lea la habitación
      this.pull.kick(clamp((from.distanceTo(this.to.target) - 4) / 8) * 11)
    }
  }

  pointer(nx: number, ny: number) { this.mouse.x = nx; this.mouse.y = ny }

  /** 0 cuando la cámara ha llegado. */
  get travel() { return this.pos.value.distanceTo(this.pos.target) + this.to.value.distanceTo(this.to.target) }

  update(dt: number, t: number, aspect: number) {
    const c = this.camera, d = dt * this.speed
    this.focus.target = this.near?.dist ?? this.view.focus ?? this.pos.target.distanceTo(this.to.target)
    this.blur.target = this.near?.blur ?? this.view.blur ?? 0
    this.pos.step(d); this.to.step(d); this.fov.step(d); this.focus.step(d); this.blur.step(d); this.exposure.step(d); this.pull.step(d)
    const k = damp(4, dt)
    this.mouse.sx += (this.mouse.x - this.mouse.sx) * k
    this.mouse.sy += (this.mouse.y - this.mouse.sy) * k
    const sway = (this.view.sway ?? 0.5) * (this.reduced ? 0 : 1)
    const right = _r.subVectors(this.to.value, this.pos.value)
    const dist = right.length()
    right.normalize()
    const fwd = _f.copy(right)
    right.cross(UP).normalize()
    const up = _u.crossVectors(right, fwd)
    let back = Math.max(0, this.pull.value)
    // ventanas estrechas: aléjate hasta que quepa lo importante
    const fit = this.view.fit ?? 0
    if (fit) {
      const half = Math.tan((this.fov.value * Math.PI) / 360) * dist * aspect
      if (half * 2 < fit) back += dist * (fit / (half * 2) - 1)
    }
    const breathe = this.reduced ? 0 : 0.012 * dist * 0.12
    c.position.copy(this.pos.value)
      .addScaledVector(right, this.mouse.sx * sway + Math.sin(t * 0.31) * breathe)
      .addScaledVector(up, this.mouse.sy * sway * 0.6 + Math.sin(t * 0.43 + 1) * breathe)
      .addScaledVector(fwd, -back)
      .add(this.offset)
    _t.copy(this.to.value).add(this.offset).addScaledVector(right, this.mouse.sx * sway * 0.22).addScaledVector(up, this.mouse.sy * sway * 0.14)
    c.lookAt(_t)
    const sh = this.shift.step(d)
    if (c.fov !== this.fov.value || c.aspect !== aspect || Math.abs(sh - this.shown) > 1e-4) {
      c.fov = this.fov.value; c.aspect = aspect; this.shown = sh
      if (Math.abs(sh) > 1e-3) c.setViewOffset(2000, 2000 / aspect, sh * 1000, 0, 2000, 2000 / aspect); else if (c.view) c.clearViewOffset()
      c.aspect = aspect
      c.updateProjectionMatrix()
    }
    c.updateMatrixWorld()
  }

  /** Punto fijo respecto a la cámara (la "mano"): derecha, arriba, delante. */
  hand(out: Vector3, x: number, y: number, z: number) {
    return out.set(x, y, -z).applyQuaternion(this.camera.quaternion).add(this.camera.position)
  }
  get quaternion(): Quaternion { return this.camera.quaternion }
}

const UP = new Vector3(0, 1, 0), _r = new Vector3(), _f = new Vector3(), _u = new Vector3(), _t = new Vector3()
