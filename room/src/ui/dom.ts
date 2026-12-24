/** Lo justo para construir interfaz sin biblioteca. */
type Child = Node | string | number | null | undefined | false | Child[]
type Props<K extends keyof HTMLElementTagNameMap> = Partial<Omit<HTMLElementTagNameMap[K], 'style' | 'children'>> & { class?: string; style?: string; [k: `on${string}`]: any; [k: `aria-${string}`]: any; [k: `data-${string}`]: any; role?: string }

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props?: Props<K> | null, ...kids: Child[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') e.className = v as string
    else if (k.startsWith('on')) e.addEventListener(k.slice(2).toLowerCase(), v as EventListener)
    else if (k in e && !k.startsWith('aria') && k !== 'style' && k !== 'list' && k !== 'role') (e as any)[k] = v
    else e.setAttribute(k, v === true ? 'true' : String(v))
  }
  add(e, kids)
  return e
}
function add(e: Node, kids: Child[]) { for (const c of kids) { if (Array.isArray(c)) add(e, c); else if (c !== null && c !== undefined && c !== false) e.appendChild(c instanceof Node ? c : document.createTextNode(String(c))) } }
export const fill = (e: Element, ...kids: Child[]) => { e.replaceChildren(); add(e, kids) }

const PATHS: Record<string, string> = {
  play: 'M7 4.5v15l13-7.5z', pause: 'M6 5h4v14H6zM14 5h4v14h-4z', stop: 'M6 6h12v12H6z', next: 'M5 5l10 7-10 7zM16 5h3v14h-3z', prev: 'M19 5L9 12l10 7zM5 5h3v14H5z',
  gear: 'M12 8.2a3.8 3.8 0 100 7.6 3.8 3.8 0 000-7.6zm9 5.3v-3l-2.4-.5a7 7 0 00-.8-1.9l1.4-2-2.1-2.1-2 1.4c-.6-.4-1.2-.6-1.9-.8L12.700 2h-3l-.5 2.600c-.7.2-1.300.4-1.900.8l-2-1.400L3.200 6.100l1.400 2c-.4.6-.6 1.200-.8 1.900L1.200 10.500v3l2.600.5c.2.7.4 1.300.8 1.900l-1.400 2 2.100 2.100 2-1.400c.6.4 1.200.6 1.900.8l.5 2.600h3l.5-2.600c.7-.2 1.300-.4 1.900-.8l2 1.400 2.100-2.100-1.400-2c.4-.6.6-1.200.8-1.900z',
  min: 'M5 12.500h14', max: 'M6 6h12v12H6z', close: 'M6 6l12 12M18 6L6 18', mini: 'M4 5h16v14H4zM12 12h8v7h-8z',
  undo: 'M9 7L4 12l5 5M4.500 12H15a5 5 0 010 10h-2', redo: 'M15 7l5 5-5 5M19.500 12H9a5 5 0 000 10h2',
  hand: 'M8 12V6.500a1.500 1.500 0 013 0V11m0-5.500a1.500 1.500 0 013 0V11m0-4a1.500 1.500 0 013 0v6c0 4-2.500 7-6 7-3 0-4.500-1.500-6-4l-2-3.500a1.400 1.400 0 012.300-1.500L8 13.500',
  marker: 'M4 20l2-6L16 4l4 4L10 18zM14 6l4 4', pen: 'M4 20l1-4L17 4l3 3L8 19zM4 20l4-1', chalk: 'M5 19L15 6l5 4L9 21zM5 19l4 2', eraser: 'M4 15l9-9 7 7-6 6H8zM9 10l7 7',
  sticker: 'M12 3l2.600 5.600 6 .7-4.500 4.100 1.200 6L12 16.400 6.700 19.400l1.200-6L3.400 9.300l6-.7z', dymo: 'M3 9h18v6H3zM6 12h1.500M10 12h1.500M14 12h1.500M18 12h.5', text: 'M5 6V4.500h14V6M12 4.500V20M9 20h6',
  photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-2.500 4 3.500M15.500 9.200a.8.8 0 100-.1', washi: 'M12 4a8 8 0 100 16 8 8 0 000-16zm0 5a3 3 0 100 6 3 3 0 000-6zM12 20h9', plus: 'M12 5v14M5 12h14', trash: 'M5 7h14M9 7V4.500h6V7M7 7l1 13h8l1-13', up: 'M6 14l6-6 6 6', down: 'M6 10l6 6 6-6', search: 'M10.500 4a6.500 6.500 0 100 13 6.500 6.500 0 000-13zM15.500 15.500L20 20', back: 'M14 5l-7 7 7 7', design: 'M4 4h7v7H4zM13 4h7v4h-7zM13 10h7v10h-7zM4 13h7v7H4z', flip: 'M4 9h13l-3-3M20 15H7l3 3', eject: 'M12 5l7 9H5zM5 18h14'
}
const SOLID = new Set(['play', 'pause', 'stop', 'next', 'prev'])
export function icon(name: string, size = 20) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('width', String(size)); s.setAttribute('height', String(size)); s.setAttribute('aria-hidden', 'true')
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  p.setAttribute('d', PATHS[name] ?? '')
  if (SOLID.has(name)) p.setAttribute('fill', 'currentColor')
  else { p.setAttribute('fill', 'none'); p.setAttribute('stroke', 'currentColor'); p.setAttribute('stroke-width', '1.7'); p.setAttribute('stroke-linejoin', 'round'); p.setAttribute('stroke-linecap', 'round') }
  s.appendChild(p)
  return s
}
