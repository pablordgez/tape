import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { beforeAll, describe, expect, it, vi } from 'vitest'

const fix = (n: string) => join(import.meta.dirname, 'fixtures', n)

// fetch con rangos sobre archivos locales, como hace el protocolo tape://
beforeAll(() => {
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const b = readFileSync(url), m = /bytes=(\d+)-(\d+)/.exec((init?.headers as Record<string, string>)?.Range ?? '')
    if (!m) return new Response(b)
    const a = Number(m[1]), z = Math.min(b.length - 1, Number(m[2]))
    return a >= b.length ? new Response(null, { status: 416 }) : new Response(b.subarray(a, z + 1), { status: 206, headers: { 'Content-Range': `bytes ${a}-${z}/${b.length}` } })
  })
})

function pcm(file: string) {
  const b = readFileSync(fix(file)), ch = b.readUInt16LE(22), bits = b.readUInt16LE(34), at = b.indexOf('data') + 8, by = bits / 8, n = (b.length - at) / (ch * by)
  const read = bits === 16 ? (o: number) => b.readInt16LE(o) / 32768 : (o: number) => b.readIntLE(o, 3) / 8388608
  return Array.from({ length: ch }, (_, c) => Float32Array.from({ length: n }, (_, i) => read(at + (i * ch + c) * by)))
}
async function whole(name: string, from = 0) {
  const { openReader } = await import('../room/src/audio/formats')
  const r = await openReader(fix(name)), out: number[][] = [[], []]
  let first = -1
  for await (const b of r.from(from)) { if (first < 0) first = b.time; b.data.forEach((d, c) => { for (const v of d) out[c].push(v) }) }
  return { r, out, first }
}

describe('lectores propios', () => {
  for (const [name, ref] of [['a16.m4a', 'a16.wav'], ['a24.m4a', 'a24.wav'], ['a16.aiff', 'a16.wav'], ['a24.aiff', 'a24.wav']]) it(`${name} es idéntico a la fuente`, async () => {
    const want = pcm(ref), { r, out } = await whole(name)
    expect(r.duration).toBeCloseTo(want[0].length / r.rate, 3)
    for (const c of [0, 1]) {
      expect(out[c].length).toBeGreaterThanOrEqual(want[c].length)
      let worst = 0
      for (let i = 0; i < want[c].length; i++) worst = Math.max(worst, Math.abs(want[c][i] - out[c][i]))
      expect(worst).toBe(0)
    }
  })
  it('ALAC salta a mitad y sigue siendo exacto', async () => {
    const want = pcm('a16.wav'), { r, out, first } = await whole('a16.m4a', 0.4), o = Math.round(first * r.rate)
    expect(first).toBeLessThanOrEqual(0.4)
    for (let i = 0; i < 2000; i++) expect(out[0][i]).toBe(want[0][o + i])
  })
})

describe('cabezal', () => {
  const SR = 44100
  type Msg = { t: string; [k: string]: any }
  async function head() {
    let Proc: any
    vi.stubGlobal('sampleRate', SR); vi.stubGlobal('currentTime', 0)
    vi.stubGlobal('AudioWorkletProcessor', class { port = { onmessage: null as any, sent: [] as Msg[], postMessage(m: Msg) { this.sent.push(m) } } })
    vi.stubGlobal('registerProcessor', (_: string, c: any) => { Proc = c })
    vi.resetModules()
    await import('../room/src/audio/head.worklet')
    const h = new Proc(), feed = { onmessage: null as any, postMessage() {} }
    const tell = (m: Msg) => h.port.onmessage({ data: m })
    tell({ t: 'port', port: feed })
    const run = (sec: number) => { const n = Math.ceil((sec * SR) / 128), L = new Float32Array(n * 128), R = new Float32Array(n * 128); for (let i = 0; i < n; i++) { const o = [[new Float32Array(128), new Float32Array(128)]]; h.process([], o); L.set(o[0][0], i * 128); R.set(o[0][1], i * 128) } return [L, R] }
    const load = (sec: number, f: (i: number) => number, length = sec) => {
      tell({ t: 'load', gen: 1, segs: [{ track: 'x', url: '', start: 0, end: sec }], length, pos: 0 })
      const N = SR / 2
      for (let k = 0; k < sec * 2; k++) feed.onmessage({ data: { t: 'pcm', gen: 1, c: { seg: 0, idx: k, rate: SR, l: Float32Array.from({ length: N }, (_, i) => f(k * N + i)), r: Float32Array.from({ length: N }, (_, i) => -f(k * N + i)) } } })
    }
    return { h, tell, run, load, events: h.port.sent as Msg[] }
  }
  const noise = (i: number) => { const x = Math.sin(i * 12.9898) * 43758.5453; return (x - Math.floor(x)) * 1.6 - 0.8 }

  it('en modo limpio entrega la fuente bit a bit', async () => {
    const { tell, run, load } = await head()
    load(6, noise)
    tell({ t: 'motor', speed: 1, tau: 0.075, audible: true })
    run(3)
    const [L, R] = run(1)
    // localiza dónde está leyendo y compara a partir de ahí
    let o = -1
    for (let i = SR * 2; i < SR * 4 && o < 0; i++) if (Math.fround(noise(i)) === L[0] && Math.fround(noise(i + 1)) === L[1]) o = i
    expect(o).toBeGreaterThan(0)
    let diff = 0
    for (let i = 0; i < SR; i++) { diff = Math.max(diff, Math.abs(L[i] - Math.fround(noise(o + i))), Math.abs(R[i] + Math.fround(noise(o + i)))) }
    expect(diff).toBe(0)
  })
  it('arranca con deriva de tono y para en seco al soltar', async () => {
    const { tell, run, load, h } = await head()
    load(6, (i) => Math.sin(i * 0.05))
    tell({ t: 'motor', speed: 1, tau: 0.075, audible: true })
    run(0.05); expect(h.speed).toBeGreaterThan(0.2); expect(h.speed).toBeLessThan(0.8)
    run(1); expect(h.speed).toBe(1)
    tell({ t: 'motor', speed: 0, tau: 0.022, audible: true }); run(0.3); expect(h.speed).toBe(0)
    expect(Math.max(...run(0.1)[0].map(Math.abs))).toBeLessThan(1e-3)
  })
  it('avisa una sola vez al acabarse la cinta', async () => {
    const { tell, run, load, events } = await head()
    load(2, noise)
    tell({ t: 'motor', speed: 1, tau: 0.075, audible: true }); run(3)
    expect(events.filter((e) => e.t === 'end')).toEqual([{ t: 'end', which: 'end' }])
  })
  it('bobina hasta el punto pedido y en el tiempo pedido', async () => {
    const { tell, run, load, h, events } = await head()
    load(2, noise, 1800)
    tell({ t: 'wind', to: 900, time: 1 }); run(1.1)
    expect(h.pos).toBeCloseTo(900, 6)
    expect(events.some((e) => e.t === 'arrived')).toBe(true)
  })
  it('el sonido de cinta colorea sin desbocarse', async () => {
    const { tell, run, load } = await head()
    load(6, (i) => 0.5 * Math.sin((i * 2 * Math.PI * 440) / SR))
    tell({ t: 'tape', on: true, type: 1, hiss: 1, wow: 1, sat: 1 }); tell({ t: 'motor', speed: 1, tau: 0.075, audible: true }); run(1)
    const [L] = run(2)
    expect(L.every(Number.isFinite)).toBe(true)
    const pk = L.reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    expect(pk).toBeGreaterThan(0.3); expect(pk).toBeLessThan(1.05)
  })
})
