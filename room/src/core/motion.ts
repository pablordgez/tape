import { Quaternion, Vector3 } from 'three'

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (t: number) => { t = clamp(t); return t * t * (3 - 2 * t) }
export const remap = (v: number, a: number, b: number, c: number, d: number) => c + (d - c) * clamp((v - a) / (b - a))
/** Suavizado exponencial independiente de la tasa de refresco. */
export const damp = (rate: number, dt: number) => 1 - Math.exp(-rate * dt)

/** Muelle amortiguado integrado de forma exacta: estable con cualquier dt e interrumpible. */
export class Spring {
  value: number
  velocity = 0
  target: number
  constructor(value = 0, public freq = 3, public ratio = 1) {
    this.value = this.target = value
  }
  set(v: number) { this.value = this.target = v; this.velocity = 0 }
  kick(v: number) { this.velocity += v }
  step(dt: number) {
    const [x, v] = solve(this.value - this.target, this.velocity, this.freq, this.ratio, dt)
    this.value = this.target + x
    this.velocity = v
    return this.value
  }
  get settled() { return Math.abs(this.value - this.target) < 1e-4 && Math.abs(this.velocity) < 1e-3 }
}

function solve(x: number, v: number, freq: number, z: number, dt: number): [number, number] {
  const w = freq * 2 * Math.PI
  if (Math.abs(z - 1) < 1e-3) {
    const e = Math.exp(-w * dt), b = v + w * x
    return [(x + b * dt) * e, (v - w * b * dt) * e]
  }
  if (z < 1) {
    const wd = w * Math.sqrt(1 - z * z), e = Math.exp(-z * w * dt)
    const c = Math.cos(wd * dt), s = Math.sin(wd * dt), b = (v + z * w * x) / wd
    const nx = e * (x * c + b * s)
    return [nx, e * ((b * wd) * c - (x * wd) * s) - z * w * nx]
  }
  const r = w * Math.sqrt(z * z - 1), r1 = -z * w + r, r2 = -z * w - r
  const c2 = (v - r1 * x) / (r2 - r1), c1 = x - c2
  const e1 = c1 * Math.exp(r1 * dt), e2 = c2 * Math.exp(r2 * dt)
  return [e1 + e2, r1 * e1 + r2 * e2]
}

export class Spring3 {
  value = new Vector3()
  velocity = new Vector3()
  target = new Vector3()
  constructor(v?: Vector3, public freq = 1.5, public ratio = 1) {
    if (v) { this.value.copy(v); this.target.copy(v) }
  }
  set(v: Vector3) { this.value.copy(v); this.target.copy(v); this.velocity.set(0, 0, 0) }
  step(dt: number) {
    for (const k of ['x', 'y', 'z'] as const) {
      const [x, v] = solve(this.value[k] - this.target[k], this.velocity[k], this.freq, this.ratio, dt)
      this.value[k] = this.target[k] + x
      this.velocity[k] = v
    }
    return this.value
  }
}

const _dq = new Quaternion(), _inv = new Quaternion(), _axis = new Vector3()

/** Muelle de rotación: guarda velocidad angular para que los giros tengan peso. */
export class SpringQ {
  value = new Quaternion()
  target = new Quaternion()
  velocity = new Vector3()
  constructor(public freq = 2, public ratio = 1) {}
  set(q: Quaternion) { this.value.copy(q); this.target.copy(q); this.velocity.set(0, 0, 0) }
  step(dt: number) {
    // error de giro como vector eje·ángulo respecto al destino
    _dq.copy(this.value).multiply(_inv.copy(this.target).invert())
    if (_dq.w < 0) _dq.set(-_dq.x, -_dq.y, -_dq.z, -_dq.w)
    const s = Math.hypot(_dq.x, _dq.y, _dq.z)
    const a = 2 * Math.atan2(s, _dq.w)
    _axis.set(_dq.x, _dq.y, _dq.z).multiplyScalar(s > 1e-8 ? a / s : 2)
    for (const k of ['x', 'y', 'z'] as const) {
      const [x, v] = solve(_axis[k], this.velocity[k], this.freq, this.ratio, dt)
      _axis[k] = x
      this.velocity[k] = v
    }
    const l = _axis.length()
    if (l > 1e-9) _dq.setFromAxisAngle(_axis.multiplyScalar(1 / l), l)
    else _dq.identity()
    this.value.copy(_dq).multiply(this.target).normalize()
    return this.value
  }
}

/** Reloj de escena: tareas por fotograma y esperas que respetan la pausa y el cierre anticipado. */
export class Ticker {
  time = 0
  private subs = new Set<(dt: number, t: number) => void>()
  add(fn: (dt: number, t: number) => void) { this.subs.add(fn); return () => { this.subs.delete(fn) } }
  tick(dt: number) {
    this.time += dt
    for (const f of [...this.subs]) f(dt, this.time)
  }
  /** Espera `s` segundos de escena. */
  wait(s: number) {
    return new Promise<void>((res) => {
      let left = s
      const off = this.add((dt) => { left -= dt; if (left <= 0) { off(); res() } })
    })
  }
  until(cond: () => boolean, timeout = 6) {
    return new Promise<void>((res) => {
      let left = timeout
      const off = this.add((dt) => { left -= dt; if (cond() || left <= 0) { off(); res() } })
    })
  }
}

export const ticker = new Ticker()
