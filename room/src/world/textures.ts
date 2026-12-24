import { CanvasTexture, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, LinearMipmapLinearFilter } from 'three'
import { rng } from '../core/random'

const loader = new TextureLoader()
const cache = new Map<string, Texture>()
export const pending: Promise<unknown>[] = []

/** Textura de archivo repetible. `srgb` solo para color. */
export function file(name: string, srgb = false, repeat = 1) {
  const key = `${name}|${srgb}|${repeat}`
  let t = cache.get(key)
  if (!t) {
    let done!: () => void
    pending.push(new Promise<void>((r) => { done = r }))
    t = loader.load(`tex/${name}.jpg`, () => done(), undefined, () => done())
    t.wrapS = t.wrapT = RepeatWrapping
    t.repeat.setScalar(repeat)
    t.anisotropy = 8
    if (srgb) t.colorSpace = SRGBColorSpace
    cache.set(key, t)
  }
  return t
}

export function canvas(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return [c, c.getContext('2d')!] as const
}

export function fromCanvas(c: HTMLCanvasElement | OffscreenCanvas, srgb = true, repeat = false) {
  const t = new CanvasTexture(c as HTMLCanvasElement)
  if (srgb) t.colorSpace = SRGBColorSpace
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping
  t.anisotropy = 8
  t.minFilter = LinearMipmapLinearFilter
  t.generateMipmaps = true
  return t
}

function memo(key: string, make: () => Texture) {
  let t = cache.get(key)
  if (!t) cache.set(key, (t = make()))
  return t
}

/** Rugosidad de aluminio cepillado: vetas horizontales finísimas y algún roce. */
export const brushed = () => memo('brushed', () => {
  const [c, g] = canvas(1024, 1024)
  const r = rng(7)
  g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 9000; i++) {
    const y = r() * 1024, l = 80 + r() * 700, x = r() * 1424 - 400, v = r()
    g.strokeStyle = v > 0.5 ? `rgba(255,255,255,${r() * 0.10})` : `rgba(0,0,0,${r() * 0.12})`
    g.lineWidth = 0.4 + r() * 0.9
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke()
  }
  return fromCanvas(c, false, true)
})

/** Huellas, polvo y roces para superficies lisas. Va en el mapa de rugosidad (canal g). */
export const smudges = () => memo('smudges', () => {
  const [c, g] = canvas(1024, 1024)
  const r = rng(21)
  g.fillStyle = '#7a7a7a'; g.fillRect(0, 0, 1024, 1024)
  for (let i = 0; i < 90; i++) {
    const x = r() * 1024, y = r() * 1024, s = 30 + r() * 170
    const k = g.createRadialGradient(x, y, 0, x, y, s)
    k.addColorStop(0, `rgba(255,255,255,${0.03 + r() * 0.12})`); k.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = k; g.fillRect(x - s, y - s, s * 2, s * 2)
  }
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(255,255,255,${0.05 + r() * 0.22})`; g.lineWidth = 0.4 + r() * 0.8
    const x = r() * 1024, y = r() * 1024, a = r() * 6.3, l = 5 + r() * 60
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + Math.cos(a) * l, y + Math.sin(a) * l, x + Math.cos(a + 0.4) * l * 1.8, y + Math.sin(a + 0.4) * l * 1.8); g.stroke()
  }
  for (let i = 0; i < 1600; i++) { g.fillStyle = `rgba(255,255,255,${r() * 0.35})`; g.fillRect(r() * 1024, r() * 1024, 1 + r(), 1 + r()) }
  return fromCanvas(c, false, true)
})

/** Grano de papel/cartón como relieve. */
export const paperGrain = () => memo('paperGrain', () => {
  const [c, g] = canvas(512, 512)
  const r = rng(3)
  const d = g.createImageData(512, 512)
  for (let i = 0; i < 512 * 512; i++) { const v = 118 + r() * 24; d.data.set([v, v, v, 255], i * 4) }
  g.putImageData(d, 0, 0)
  for (let i = 0; i < 1200; i++) {
    g.strokeStyle = r() > 0.5 ? 'rgba(255,255,255,.10)' : 'rgba(0,0,0,.10)'; g.lineWidth = 0.6
    const x = r() * 512, y = r() * 512, a = r() * 6.3
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 14, y + Math.sin(a) * 14); g.stroke()
  }
  return fromCanvas(c, false, true)
})

/** Granulado fino de plástico inyectado. */
export const plasticGrain = () => memo('plasticGrain', () => {
  const [c, g] = canvas(512, 512)
  const r = rng(11)
  g.fillStyle = '#808080'; g.fillRect(0, 0, 512, 512)
  for (let i = 0; i < 16000; i++) {
    const s = 1 + r() * 2.2
    g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,.20)' : 'rgba(0,0,0,.20)'
    g.beginPath(); g.arc(r() * 512, r() * 512, s, 0, 7); g.fill()
  }
  return fromCanvas(c, false, true)
})
