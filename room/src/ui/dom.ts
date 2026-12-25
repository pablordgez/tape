/** Lo justo para construir interfaz sin biblioteca. */
type Child = Node | string | number | null | undefined | false | Child[]
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'children'>> & { class?: string; style?: string; [k: `on${string}`]: any; [k: `aria-${string}`]: any; [k: `data-${string}`]: any; role?: string }
/** Lo que cada nodo recuerda para poder ponerse al día sin que haya que tirarlo. */
interface Memo { __on?: Record<string, ((e: Event) => void) | undefined>; __props?: Record<string, unknown> }
type Live = HTMLElement & Memo

const relay = (e: Event) => (e.currentTarget as Live).__on?.[e.type]?.call(e.currentTarget, e)
const listen = (e: Live, type: string, f?: (e: Event) => void) => { const on = (e.__on ??= {}); if (!(type in on)) e.addEventListener(type, relay); on[type] = f }

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props<K> | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag), live = e as unknown as Live
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') e.className = v as string
    else if (k.startsWith('on')) listen(live, k.slice(2).toLowerCase(), v as (e: Event) => void)
    else if (k in e && !k.startsWith('aria') && k !== 'style' && k !== 'list' && k !== 'role') { (e as any)[k] = v; (live.__props ??= {})[k] = v }
    else e.setAttribute(k, v === true ? 'true' : String(v))
  }
  add(e, kids)
  return e
}
function add(e: Node, kids: Child[]) { for (const c of kids) { if (Array.isArray(c)) add(e, c); else if (c !== null && c !== undefined && c !== false) e.appendChild(c instanceof Node ? c : document.createTextNode(String(c))) } }
export const fill = (e: Element, ...kids: Child[]) => { e.replaceChildren(); add(e, kids) }

/**
 * Como `fill`, pero conserva los nodos que ya estaban. Un botón que se destruye entre pulsar y soltar
 * pierde el clic; así sigue siendo el mismo aunque el cuarto cambie por debajo. `data-k` lo identifica.
 */
export function patch(e: Element, ...kids: Child[]) { const f = document.createDocumentFragment(); add(f, kids); sync(e, [...f.childNodes]) }

const keyOf = (n: Node) => (n instanceof Element ? n.getAttribute('data-k') : null)
function same(a: Node, b: Node) {
  if (a.nodeType !== b.nodeType) return false
  if (!(a instanceof Element)) return true
  return a.tagName === (b as Element).tagName && keyOf(a) === keyOf(b) && (a.tagName !== 'CANVAS' || !!keyOf(a))
}
function sync(parent: Element, next: Node[]) {
  const keyed = new Map<string, Node>()
  for (const c of parent.childNodes) { const k = keyOf(c); if (k) keyed.set(k, c) }
  const keep = new Set<Node>()
  let at: ChildNode | null = parent.firstChild
  for (const n of next) {
    const k = keyOf(n), known = k ? keyed.get(k) : undefined
    const old = known && same(known, n) ? known : at && !k && !keyOf(at) && same(at, n) ? at : null
    if (!old || old === n) { if (n !== at) parent.insertBefore(n, at); else at = at.nextSibling; keep.add(n); continue }
    if (old === at) at = at.nextSibling
    else parent.insertBefore(old, at)
    keep.add(old)
    morph(old, n)
  }
  for (const c of [...parent.childNodes]) if (!keep.has(c)) c.remove()
}
function morph(a: Node, b: Node) {
  if (!(a instanceof Element)) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return }
  const n = b as Element, x = a as unknown as Live, y = b as unknown as Live
  if (a.tagName === 'CANVAS') return
  for (const at of [...a.attributes]) if (!n.hasAttribute(at.name)) a.removeAttribute(at.name)
  for (const at of n.attributes) if (a.getAttribute(at.name) !== at.value) a.setAttribute(at.name, at.value)
  for (const t of new Set([...Object.keys(x.__on ?? {}), ...Object.keys(y.__on ?? {})])) listen(x, t, y.__on?.[t])
  sync(a, [...n.childNodes])
  const was = x.__props ?? {}, now = y.__props ?? {}
  for (const k of Object.keys(was)) if (!(k in now)) (x as any)[k] = typeof was[k] === 'boolean' ? false : ''
  for (const [k, v] of Object.entries(now)) if ((x as any)[k] !== v && !(k === 'value' && a.tagName === 'INPUT' && (a.matches(':active') || (a === document.activeElement && was[k] === v)))) (x as any)[k] = v
  x.__props = now
}

/** Botón de goma moldeada. La zona sensible no se mueve: solo se hunde la tapa de dentro. */
export const cap = (label: Child, f: (e: Event) => void, o: { tone?: string; key?: string; pic?: Node; k?: string; class?: string; off?: boolean; aria?: string } = {}) =>
  h('button', { class: `cap ${o.tone ?? 'pearl'} ${o.class ?? ''}`, 'data-k': o.k ?? (typeof label === 'string' ? label : undefined), 'aria-label': o.aria, title: o.aria, disabled: o.off, onclick: f }, h('span', { class: 'face' }, o.pic, label, o.key ? h('kbd', null, o.key) : null))
/** Mando deslizante con la ranura llena hasta donde está. */
export function fader(p: Props<'input'> & { min: string; max: string; value: string }) {
  const lo = Number(p.min), hi = Number(p.max), at = (v: number) => ((v - lo) / (hi - lo)) * 100, zero = lo < 0 ? at(0) : 0, k = (v: number) => `--a:${Math.min(zero, at(v)).toFixed(1)}%;--v:${Math.max(zero, at(v)).toFixed(1)}%`, input = p.oninput as ((e: Event) => void) | undefined
  return h('input', { ...p, type: 'range', class: `fader ${p.class ?? ''}`, style: k(Number(p.value)), oninput: (e: Event) => { const x = e.target as HTMLInputElement; x.setAttribute('style', k(Number(x.value))); input?.(e) } })
}

const gap = (r: DOMRect, x: number, y: number) => Math.hypot(Math.max(r.left - x, 0, x - r.right), Math.max(r.top - y, 0, y - r.bottom))
/** Buen pulso no hace falta: vale rozar el borde de un botón, y vale soltar un poco fuera. */
export function forgive(ui: HTMLElement) {
  let held: { b: HTMLButtonElement; id: number; x: number; y: number; done: boolean; drag: boolean } | null = null
  const drop = () => { held?.b.classList.remove('held'); held = null }
  addEventListener('pointerdown', (e) => {
    drop()
    const t = e.target as Element
    if (e.button || !ui.contains(t)) return
    let b = t.closest('button')
    if (!b && !t.closest('input, select, label, [draggable=true]')) {
      const near = t.closest('[data-snap]')
      let best = 14
      for (const c of near?.querySelectorAll('button') ?? []) { const d = c.disabled ? 99 : gap(c.getBoundingClientRect(), e.clientX, e.clientY); if (d < best) { best = d; b = c } }
    }
    if (!b || b.disabled) return
    held = { b, id: e.pointerId, x: e.clientX, y: e.clientY, done: false, drag: false }
    b.classList.add('held')
  }, true)
  addEventListener('click', (e) => { if (held?.b.contains(e.target as Node)) held.done = true }, true)
  addEventListener('pointerup', (e) => {
    const h = held
    if (!h || e.pointerId !== h.id) return
    h.b.classList.remove('held')
    // el clic del navegador, si lo hay, llega antes que esto
    setTimeout(() => { if (!h.done && h.b.isConnected && gap(h.b.getBoundingClientRect(), e.clientX, e.clientY) < 24) h.b.click(); if (held === h) held = null; if (!h.b.closest('[role=dialog]')) h.b.blur() })
  }, true)
  addEventListener('pointercancel', () => { if (!held?.drag) drop() }, true)
  // en una fila que se puede arrastrar basta un temblor para empezar: si no fue a ninguna parte, era un clic
  addEventListener('dragstart', (e) => { if (!held) return; if (held.b.closest('.mv')) e.preventDefault(); else held.drag = true }, true)
  addEventListener('dragend', (e) => { const h = held; drop(); if (h?.drag && Math.hypot(e.clientX - h.x, e.clientY - h.y) < 16) h.b.click() }, true)
}

const PATHS: Record<string, string> = {
  play: 'M8.500 5.600c0-1.200 1.300-1.900 2.300-1.300l8.600 5.700c1.300.9 1.300 2.900 0 3.800l-8.600 5.700c-1 .7-2.300 0-2.300-1.200z', pause: 'M8.200 5h1.600c.7 0 1.200.5 1.200 1.200v11.600c0 .7-.5 1.200-1.200 1.200H8.200c-.7 0-1.200-.5-1.200-1.200V6.200C7 5.500 7.500 5 8.200 5zM14.200 5h1.600c.7 0 1.200.5 1.200 1.200v11.600c0 .7-.5 1.200-1.200 1.200h-1.600c-.7 0-1.200-.5-1.200-1.200V6.200c0-.7.5-1.200 1.200-1.200z',
  next: 'M4 7.200c0-1 1.100-1.500 1.900-1l6.600 4.800c.7.5.7 1.500 0 2l-6.600 4.800c-.8.5-1.900 0-1.900-1zM12.500 7.200c0-1 1.100-1.500 1.900-1L21 11c.7.5.7 1.500 0 2l-6.600 4.800c-.8.5-1.900 0-1.900-1z', prev: 'M20 7.200c0-1-1.100-1.500-1.900-1L11.500 11c-.7.5-.7 1.500 0 2l6.600 4.800c.8.5 1.900 0 1.900-1zM11.500 7.200c0-1-1.100-1.500-1.900-1L3 11c-.7.5-.7 1.500 0 2l6.600 4.800c.8.5 1.900 0 1.900-1z',
  gear: 'M4 7h9M17.500 7H20M4 12h2.500M11 12h9M4 17h7M15.500 17H20M15.200 4.800a2.200 2.200 0 100 4.400 2.200 2.200 0 000-4.400zM8.800 9.800a2.200 2.200 0 100 4.400 2.200 2.200 0 000-4.400zM13.200 14.800a2.200 2.200 0 100 4.400 2.200 2.200 0 000-4.400z',
  min: 'M6 12.500h12', max: 'M8.500 6.500h7a2 2 0 012 2v7a2 2 0 01-2 2h-7a2 2 0 01-2-2v-7a2 2 0 012-2z', close: 'M7 7l10 10M17 7L7 17', mini: 'M6 5h12a2 2 0 012 2v10a2 2 0 01-2 2H6a2 2 0 01-2-2V7a2 2 0 012-2zM13 12.500h4v3.500h-4z',
  undo: 'M9 6L4.500 10.500 9 15M5 10.500h9a5 5 0 010 10h-2.500', redo: 'M15 6l4.500 4.500L15 15M19 10.500h-9a5 5 0 000 10h2.500',
  plus: 'M12 6v12M6 12h12', up: 'M6.500 14.500L12 9l5.500 5.500', down: 'M6.500 9.500L12 15l5.500-5.500', search: 'M10.500 4.500a6 6 0 100 12 6 6 0 000-12zM15 15l4.500 4.500', left: 'M14.500 6L8.500 12l6 6', right: 'M9.500 6l6 6-6 6'
}
const SOLID = new Set(['play', 'pause', 'next', 'prev'])
const svg = (size: number, box = '0 0 24 24') => {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', box); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('aria-hidden', 'true')
  return s
}
export function icon(name: string, size = 20) {
  const s = svg(size), p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', PATHS[name] ?? '')
  if (SOLID.has(name)) p.setAttribute('fill', 'currentColor')
  else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '2.2'); p.setAttribute('stroke-linejoin', 'round'); p.setAttribute('stroke-linecap', 'round') }
  s.appendChild(p)
  return s
}

/** Dibujitos a color, como calcomanías: tinta, relleno `--c` y un brillo. */
const K = '#232b4d', W = '#fff'
const line = (d: string, w = 2) => `<path d="${d}" fill="none" stroke="${K}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`
const body = (d: string, c = 'var(--c)') => `<path d="${d}" fill="${c}" stroke="${K}" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`
const PICS: Record<string, [color: string, art: string]> = {
  room: ['#ffc53d', body('M5 14.500L16 5l11 9.500V25a2 2 0 01-2 2H7a2 2 0 01-2-2z') + body('M13 27v-7a3 3 0 016 0v7z', '#ff7a45') + line('M9 13.500l3-2.600', 1.8).replace(K, W)],
  shelf: ['#ff7d9c', body('M4 8a2 2 0 012-2h20a2 2 0 012 2v4H4z') + body('M4 12h24v7H4z', '#5cc9ae') + body('M4 19h24v5a2 2 0 01-2 2H6a2 2 0 01-2-2z', '#ffc53d') + line('M8.500 9h8M8.500 15.500h5M8.500 22.500h9M23.500 9h.1M23.500 15.500h.1M23.500 22.500h.1')],
  deck: ['#ff7a45', body('M3 9.500A2.500 2.500 0 015.500 7h21A2.500 2.500 0 0129 9.500v13a2.500 2.500 0 01-2.500 2.500h-21A2.500 2.500 0 013 22.500z') + body('M9 13h14a2.500 2.500 0 010 5H9a2.500 2.500 0 010-5z', W) + `<circle cx="10" cy="15.500" r="1.300" fill="${K}"/><circle cx="22" cy="15.500" r="1.300" fill="${K}"/>` + body('M10 25l1.500-3.500h9L22 25z', '#ffd9c7') + line('M6.500 10h6', 1.6).replace(K, W)],
  walkman: ['#57b4ff', line('M6 19v-3a10 10 0 0120 0v3', 2.4) + body('M4 19.500A2.500 2.500 0 016.500 17H9v9H6.500A2.500 2.500 0 014 23.500z') + body('M28 19.500a2.500 2.500 0 00-2.500-2.500H23v9h2.500a2.500 2.500 0 002.500-2.500z')],
  tv: ['#4fcfa6', line('M11 3.500L16 9l5-5.500') + body('M3.500 12A3 3 0 016.500 9h19a3 3 0 013 3v12a3 3 0 01-3 3h-19a3 3 0 01-3-3z') + body('M7 15a2.500 2.500 0 012.500-2.500h8A2.500 2.500 0 0120 15v6a2.500 2.500 0 01-2.500 2.500h-8A2.500 2.500 0 017 21z', '#eafff6') + `<circle cx="24.200" cy="14.500" r="1.500" fill="${K}"/><circle cx="24.200" cy="19.500" r="1.500" fill="${K}"/>` + line('M10 19.500l2-3 2.200 3 2.300-4', 1.6)],
  bench: ['#b08cff', body('M5 27l1.700-7L20.500 6.200a2.800 2.800 0 014 0l1.300 1.300a2.800 2.800 0 010 4L12 25.300z') + body('M5 27l1.700-7 5.300 5.300z', '#ffe2b8') + line('M17.800 9l5.200 5.200') + line('M12 18.500l6-6', 1.8).replace(K, W)],
  music: ['#ff7a45', body('M4 13h24l-2 11.500a2.500 2.500 0 01-2.500 2H8.500a2.500 2.500 0 01-2.500-2z') + body('M3 9.500A1.500 1.500 0 014.500 8h23A1.500 1.500 0 0129 9.500V13H3z', '#ffc53d') + line('M13 17.500h6')],
  sound: ['#57b4ff', body('M6 6.500A2.500 2.500 0 018.500 4h15A2.500 2.500 0 0126 6.500v19a2.500 2.500 0 01-2.500 2.500h-15A2.500 2.500 0 016 25.500z') + `<circle cx="16" cy="19.500" r="5" fill="#eaf5ff" stroke="${K}" stroke-width="2"/><circle cx="16" cy="19.500" r="1.400" fill="${K}"/><circle cx="16" cy="9.500" r="2" fill="${K}"/>`],
  look: ['#4fcfa6', body('M4 9.500A2.500 2.500 0 016.500 7h19A2.500 2.500 0 0128 9.500v13a2.500 2.500 0 01-2.500 2.500h-19A2.500 2.500 0 014 22.500z') + `<circle cx="21.500" cy="12.500" r="2.200" fill="#ffc53d" stroke="${K}" stroke-width="1.600"/>` + body('M5 23.500l7-8 5 5.500 3-3 6 6.200a2.500 2.500 0 01-1 .8h-19a2.500 2.500 0 01-1-1.500z', '#eafff6')],
  access: ['#ff7d9c', `<circle cx="16" cy="16" r="12" fill="var(--c)" stroke="${K}" stroke-width="2"/><circle cx="16" cy="10" r="1.900" fill="${K}"/>` + line('M10 13.700l6 1.100 6-1.100M16 14.800v4M13 24l3-5.200L19 24')],
  keys: ['#b08cff', body('M3 11.500A2.500 2.500 0 015.500 9h21a2.500 2.500 0 012.500 2.500v9a2.500 2.500 0 01-2.500 2.500h-21A2.500 2.500 0 013 20.500z') + line('M8 13.500h.1M12 13.500h.1M16 13.500h.1M20 13.500h.1M24 13.500h.1M11 18.500h10', 2.4)],
  hand: ['#ffd9b0', body('M10 17V8.500a2 2 0 014 0V7a2 2 0 014 0v1.500a2 2 0 014 0V11a2 2 0 014 0v8c0 5-3.500 8.500-8.500 8.500-4 0-6-1.500-8-5l-3-5.200a2 2 0 013.500-2z') + line('M14 8.500V15M18 8.500V15M22 11v4.500')],
  marker: ['#ff5d4d', body('M12 15h8v11.500a1.500 1.500 0 01-1.500 1.500h-5a1.500 1.500 0 01-1.500-1.500z') + body('M13 15l1-5h4l1 5z', W) + body('M14.500 10V5.500l3-1.500v6z', '#ff5d4d') + line('M12 21h8', 1.8)],
  pen: ['#4f7dff', body('M12.500 12h7v11l-3.500 5-3.500-5z', '#dfe8ff') + body('M12.500 6A1.800 1.800 0 0114.300 4h3.400a1.800 1.800 0 011.800 1.800V14h-7z') + line('M22.500 7v6M19.500 7h3', 1.8) + line('M16 25.500v2')],
  chalk: ['#ffb02e', body('M11 13h10v13a2 2 0 01-2 2h-6a2 2 0 01-2-2z') + body('M12.500 13l1.500-8.500h4l1.500 8.500z', '#ffd27a') + line('M11 17.500h10M11 23h10', 1.8)],
  eraser: ['#ff8fab', body('M5 19.500l11-11.300a2.500 2.500 0 013.500 0l6.300 6.300a2.500 2.500 0 010 3.500L17.500 26H10l-5-3.500a2 2 0 010-3z') + body('M12.500 11.800l9.800 9.700L17.500 26H10l-5-3.500a2 2 0 010-3z', W) + line('M14 27.500h13')],
  sticker: ['#ffc53d', body('M16 4l3.600 7.300 8 1.200-5.800 5.600 1.400 8L16 22.300l-7.200 3.800 1.400-8L4.400 12.500l8-1.200z') + `<circle cx="13.300" cy="15" r="1.200" fill="${K}"/><circle cx="18.700" cy="15" r="1.200" fill="${K}"/>` + line('M13.500 18.300a3.500 3.500 0 005 0', 1.6)],
  dymo: ['#ff5d4d', body('M3 12.500A1.500 1.500 0 014.500 11h23a1.500 1.500 0 011.500 1.500v7a1.500 1.500 0 01-1.500 1.500h-23A1.500 1.500 0 013 19.500z') + line('M7.500 18l2-4.500 2 4.500M14.500 13.800v4.200h2.200a1.200 1.200 0 000-2.400h-2.200 1.800a.9.900 0 000-1.800zM24.500 14.300a2.200 2.200 0 100 3.300', 1.6).replace(K, W)],
  text: ['#57b4ff', body('M5 8a2 2 0 012-2h18a2 2 0 012 2v4h-4v-1.500h-4.500V22H21v4H11v-4h2.500V10.500H9V12H5z')],
  washi: ['#4fcfa6', `<circle cx="15" cy="16" r="11" fill="var(--c)" stroke="${K}" stroke-width="2"/><circle cx="15" cy="16" r="5" fill="#eafff6" stroke="${K}" stroke-width="2"/>` + body('M15 23h13l-1.300 2 1.300 2H15z')],
  photo: ['#57b4ff', body('M6 5h20v23H6z', W) + body('M9 8h14v13H9z') + `<circle cx="19" cy="12" r="1.800" fill="#ffc53d"/>` + line('M9.500 19.500l4-4.500 3 3 2-1.500 4 4', 1.7)],
  design: ['#b08cff', body('M5 7a2 2 0 012-2h7v10H5z') + body('M18 5h7a2 2 0 012 2v5h-9z', '#ffc53d') + body('M5 19h9v8H7a2 2 0 01-2-2z', '#4fcfa6') + body('M18 16h9v9a2 2 0 01-2 2h-7z', '#ff7d9c')]
}
export function pic(name: string, size = 32) {
  const s = svg(size, '0 0 32 32'), [c, art] = PICS[name] ?? ['', '']
  s.setAttribute('style', `--c:${c}`)
  s.innerHTML = art
  return s
}
