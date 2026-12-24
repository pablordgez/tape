/** Estado observable mínimo: un valor y quien quiera enterarse de sus cambios. */
export class Signal<T> {
  private subs = new Set<(v: T, prev: T) => void>()
  constructor(private v: T) {}
  get value() { return this.v }
  set value(n: T) {
    if (Object.is(n, this.v)) return
    const p = this.v
    this.v = n
    for (const f of [...this.subs]) f(n, p)
  }
  /** Avisa aunque la referencia sea la misma (listas mutadas en sitio). */
  touch() { for (const f of [...this.subs]) f(this.v, this.v) }
  on(f: (v: T, prev: T) => void, now = false) {
    this.subs.add(f)
    if (now) f(this.v, this.v)
    return () => { this.subs.delete(f) }
  }
}

type Handler = (...a: any[]) => void
export class Emitter<E extends Record<string, any[]>> {
  private m = new Map<keyof E, Set<Handler>>()
  on<K extends keyof E>(k: K, f: (...a: E[K]) => void) {
    let s = this.m.get(k)
    if (!s) this.m.set(k, (s = new Set()))
    s.add(f as Handler)
    return () => { s.delete(f as Handler) }
  }
  emit<K extends keyof E>(k: K, ...a: E[K]) {
    for (const f of [...(this.m.get(k) ?? [])]) f(...a)
  }
}
