// Los ruidos del cuarto: descarga grabaciones reales (todas CC0, de Freesound), recorta cada golpe, lo suaviza
// y lo iguala de volumen. Deja room/public/snd. Necesita ffmpeg.   node workshop/sounds.mjs
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url)), cache = join(here, 'src-assets', 'sounds'), out = join(here, '..', 'room', 'public', 'snd'), SR = 48000
mkdirSync(cache, { recursive: true }); mkdirSync(out, { recursive: true })

/** id: [ruta en la CDN, quién la grabó, qué es] */
const SOURCES = {
  403247: ['403/403247_4497285', 'Nekkowe', 'teclas e interruptores de un radiocasete Sony CFD-9'],
  796610: ['796/796610_5334486', 'DSAron', 'interruptor de un radiocasete Siemens'],
  624637: ['624/624637_8687888', 'OneKellyOrdered', 'tecla PLAY de un Casio AS-51R'],
  275631: ['275/275631_5286375', 'hanneswannerberger', 'botón metálico de un magnetófono'],
  556633: ['556/556633_10713160', 'cookies+policy', 'selector rotatorio'],
  556636: ['556/556636_10713160', 'cookies+policy', 'interruptor de palanca'],
  376059: ['376/376059_1595545', 'stecman', 'puerta de una pletina con freno'],
  680834: ['680/680834_8154780', 'not_yr', 'caja de casete'],
  680835: ['680/680835_8154780', 'not_yr', 'casete en las manos'],
  504512: ['504/504512_4354684', 'AviZiv', 'abrir y cerrar cajas, sacar y guardar cintas'],
  563717: ['563/563717_5681150', 'General_Kukov', 'casete: bisagra, golpecitos y plástico'],
  826353: ['826/826353_8432168', 'submergent', 'casete que sale de la caja y entra en la pletina'],
  662965: ['662/662965_14490715', 'Solar01', 'casete que entra en la pletina'],
  877301: ['877/877301_16682330', 'loganzsound', 'muescas de un selector'],
  395125: ['395/395125_3159560', 'jsbarrett', 'interruptor de un flexo'],
  631539: ['631/631539_13885154', 'greatsoundstube', 'interruptor de una lámpara de pie'],
  693942: ['693/693942_2439420', 'samchitto', 'selector'],
  693859: ['693/693859_9395330', 'Fission9', 'botón de encendido de una tele de tubo'],
  398026: ['398/398026_7586736', 'swordofkings128', 'hojas de papel'],
  369915: ['369/369915_2402876', 'Mrthenoronha', 'cinta adhesiva'],
  834340: ['834/834340_9616576', 'IENBA', 'golpecitos sobre papel'],
  235505: ['235/235505_3293865', 'CS279', 'grapadora'],
  855775: ['855/855775_12380230', 'Oldome', 'carraca de una brida'],
  669920: ['669/669920_9129912', 'el_boss', 'tapa de un rotulador'],
  680721: ['680/680721_3242494', 'robni7', 'motor de un Walkman de Sony'],
  840283: ['840/840283_15176424', 'Robo9418', 'avance rápido de una Technics M8'],
  481076: ['481/481076_6652872', 'khenshom', 'rotulador sobre papel'],
  565206: ['565/565206_6652872', 'khenshom', 'bolígrafo sobre papel'],
  871478: ['871/871478_1411678', 'wstarling', 'cera sobre papel'],
  584945: ['584/584945_1481531', 'richwise', 'lluvia'],
  797667: ['797/797667_10938187', 'HenKonen', 'gotas contra la ventana'],
  440574: ['440/440574_39142', 'ES335-001', 'grillos de noche'],
  761024: ['761/761024_9616576', 'IENBA', 'el silencio de una habitación']
}

/** nombre: [nivel en dB, corte de agudos en Hz, ...[grabación, desde, dura]] */
const HITS = {
  keyDown: [-23, 9000, [403247, 1.5, 0.42], [403247, 2.8, 0.4], [403247, 4.12, 0.42], [403247, 12.93, 0.42]],
  keyUp: [-29, 8000, [403247, 5.26, 0.24], [403247, 6.0, 0.28], [403247, 6.78, 0.3], [403247, 7.52, 0.22]],
  wmKey: [-26, 9000, [624637, 2.42, 0.3], [624637, 5.98, 0.3], [624637, 11.0, 0.3]],
  latch: [-28, 8500, [796610, 7.255, 0.16], [796610, 3.08, 0.16], [796610, 8.815, 0.16]],
  solenoid: [-22, 8000, [275631, 0.36, 0.7], [796610, 6.72, 0.46], [796610, 0.99, 0.5]],
  doorOpen: [-25, 9000, [376059, 6.84, 0.64], [376059, 8.45, 0.74]],
  doorClose: [-22, 9000, [376059, 1.55, 0.53], [376059, 3.38, 0.62], [376059, 5.16, 0.68]],
  caseOpen: [-25, 9500, [680834, 1.6, 0.5], [680834, 3.0, 0.42], [504512, 0.1, 0.5]],
  caseClose: [-23, 9500, [504512, 11.52, 0.42], [504512, 21.93, 0.35], [504512, 6.12, 0.35]],
  tapeOut: [-28, 9000, [826353, 4.12, 0.62], [826353, 6.27, 0.55], [680835, 5.24, 0.44]],
  tapeIn: [-25, 9000, [662965, 4.33, 0.46], [826353, 7.6, 0.62], [826353, 8.28, 0.4]],
  handle: [-32, 8000, [680835, 2.19, 0.42], [680835, 4.09, 0.5], [680835, 11.14, 0.3]],
  shelfOut: [-29, 8500, [504512, 3.92, 0.42], [504512, 12.47, 0.45], [504512, 6.7, 0.4]],
  shelfIn: [-27, 8500, [563717, 3.33, 0.3], [504512, 17.24, 0.3], [504512, 8.2, 0.36]],
  tick: [-37, 6500, [563717, 20.92, 0.1], [563717, 22.5, 0.1], [563717, 23.36, 0.1], [563717, 26.38, 0.1]],
  detent: [-33, 7500, [877301, 2.98, 0.11], [877301, 3.14, 0.11], [877301, 3.29, 0.11], [877301, 4.18, 0.11]],
  lever: [-28, 8500, [556636, 0.05, 0.17], [556636, 0.45, 0.15], [403247, 8.52, 0.2]],
  lamp: [-26, 9000, [395125, 0.055, 0.28], [631539, 0.64, 0.17], [631539, 1.86, 0.24]],
  channel: [-24, 8000, [556633, 0.11, 0.4], [693942, 1.64, 0.4]],
  tvOn: [-22, 9500, [693859, 0, 0.38]],
  tvOff: [-23, 9000, [693859, 0.89, 0.54]],
  paper: [-29, 9500, [398026, 3.42, 0.6], [398026, 5.52, 0.75], [398026, 7.3, 0.7], [398026, 12.18, 0.4]],
  peel: [-31, 9000, [369915, 1.74, 0.4], [369915, 2.27, 0.42], [369915, 0.06, 0.4]],
  stick: [-27, 7000, [834340, 13.63, 0.26], [834340, 15.68, 0.24], [834340, 17.13, 0.26]],
  punch: [-25, 9000, [235505, 0.02, 0.14], [235505, 0.165, 0.32]],
  ratchet: [-34, 7000, [855775, 0.165, 0.08], [855775, 0.395, 0.08], [855775, 0.65, 0.08], [855775, 0.945, 0.08]],
  cap: [-28, 9000, [669920, 0.24, 0.16], [669920, 1.5, 0.15]]
}
/** Bucles: trozos que se funden entre sí. Los de lluvia mezclan varias grabaciones. */
const LOOPS = {
  motor: { db: -30, hi: 9000, ch: 1, mix: [[[680721, 4, 12]]] },
  wind: { db: -30, hi: 8000, ch: 1, mix: [[[840283, 0, 1.34]]], raw: true },
  marker: { db: -30, hi: 9000, ch: 1, lo: 300, mix: [[[481076, 6.3, 1.8], [481076, 11.55, 1.6], [481076, 17.2, 2]]] },
  pen: { db: -30, hi: 10000, ch: 1, lo: 300, mix: [[[565206, 0.65, 1.5], [565206, 7.65, 1.3], [565206, 10.82, 0.75], [565206, 12.42, 0.8]]] },
  chalk: { db: -30, hi: 9000, ch: 1, lo: 200, mix: [[[871478, 9.2, 0.95], [871478, 11.1, 0.75], [871478, 12.45, 0.85], [871478, 17.6, 1.2]]] },
  rain: { db: -30, hi: 9000, ch: 2, mix: [[[584945, 4, 44]], [[797667, 30, 44]]] },
  night: { db: -34, hi: 9000, ch: 2, mix: [[[440574, 60, 44]]] },
  room: { db: -42, hi: 6000, lo: 90, ch: 2, mix: [[[761024, 1.5, 24]]] }
}

/** Lo que puede tardar en llegar el golpe, en segundos: al pulsar no hay espera, y una puerta primero viaja. */
const LEAD = { doorClose: 0.13, tapeIn: 0.05, tapeOut: 0.04, paper: 0.03, handle: 0.03, tvOff: 0.03 }

const rms = (db) => 10 ** (db / 20)
const pcm = new Map()
async function load(id, ch) {
  const key = `${id}/${ch}`
  if (pcm.has(key)) return pcm.get(key)
  const f = join(cache, `${id}.ogg`)
  if (!existsSync(f)) { const r = await fetch(`https://cdn.freesound.org/previews/${SOURCES[id][0]}-hq.ogg`); if (!r.ok) throw new Error(`${r.status} al bajar ${id}`); writeFileSync(f, Buffer.from(await r.arrayBuffer())); console.log('bajada', id, SOURCES[id][2]) }
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', String(ch), '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 30 }), all = new Float32Array(b.buffer, b.byteOffset, b.length / 4)
  const c = Array.from({ length: ch }, (_, k) => Float32Array.from({ length: all.length / ch }, (_, i) => all[i * ch + k]))
  pcm.set(key, c)
  return c
}
/** Dos polos Butterworth, paso alto o bajo. */
function filter(x, hz, high) {
  const w = (2 * Math.PI * hz) / SR, c = Math.cos(w), al = Math.sin(w) / Math.SQRT2, a0 = 1 + al, b1 = (high ? -(1 + c) : 1 - c) / a0, b0 = (high ? -b1 : b1) / 2, a1 = (-2 * c) / a0, a2 = (1 - al) / a0
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0
  return x.map((v) => { const y = (high ? b0 * (v + x2) + b1 * x1 : b0 * (v + x2) + b1 * x1) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; return y })
}
/** Volumen percibido: la ventana de 40 ms más fuerte, sin contar los graves que apenas se oyen. */
function loud(x, win = 0.04) { const y = filter(x, 200, true), n = Math.round(win * SR), h = n >> 2; let m = 0; for (let s = 0; s === 0 || s + n <= y.length; s += h) { let e = 0; const t = Math.min(y.length, s + n); for (let i = s; i < t; i++) e += y[i] * y[i]; m = Math.max(m, e / n) } return Math.sqrt(m) }
const cut = (x, s, d) => x.slice(Math.round(s * SR), Math.round((s + d) * SR))
const write = (name, chans, rate) => { const n = chans[0].length, a = new Float32Array(n * chans.length); chans.forEach((c, k) => c.forEach((v, i) => { a[i * chans.length + k] = v })); execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', String(chans.length), '-i', '-', '-c:a', 'libopus', '-b:a', rate, join(out, name + '.ogg')], { input: Buffer.from(a.buffer) }) }

// ————— golpes: todos en una sola tira con silencio entre medias —————
const strip = [], map = {}
let at = 0.05
strip.push(new Float32Array(0.05 * SR))
for (const [name, [db, hi, ...takes]] of Object.entries(HITS)) {
  map[name] = []
  for (const [id, s, d] of takes) {
    const src = filter(filter(cut((await load(id, 1))[0], Math.max(0, s - 0.04), d + 0.3), 70, true), hi, false), top = src.slice(0, (d + 0.04) * SR).reduce((m, v) => Math.max(m, Math.abs(v)), 0)
    let hit = 0; while (Math.abs(src[hit]) < top * 0.16) hit++
    const x = src.slice(Math.max(0, hit - Math.round((LEAD[name] ?? 0.006) * SR)), Math.max(0, hit - Math.round((LEAD[name] ?? 0.006) * SR)) + Math.round(d * SR))
    const n = x.length, a = Math.round(0.0015 * SR), z = Math.round(Math.min(0.12, d * 0.4) * SR)
    for (let i = 0; i < a; i++) x[i] *= i / a
    for (let i = 0; i < z; i++) x[n - 1 - i] *= 0.5 - 0.5 * Math.cos((Math.PI * i) / z)
    const k = rms(db) / loud(x)
    // un golpe muy seco puede pasarse de pico: redondea en vez de recortar
    let pk = 0
    for (let i = 0; i < n; i++) { const v = x[i] * k, m = Math.abs(v); x[i] = m > 0.5 ? Math.sign(v) * (0.5 + 0.35 * Math.tanh((m - 0.5) / 0.35)) : v; pk = Math.max(pk, Math.abs(x[i])) }
    // cuánto tarda en llegar el golpe: si es mucho, la tecla parecería perezosa
    let first = 0; while (first < n && Math.abs(x[first]) < pk * 0.2) first++
    console.log(`${name.padEnd(10)} ${String(id).padEnd(7)} ${(20 * Math.log10(k)).toFixed(0).padStart(4)} dB  pico ${pk.toFixed(2)}  llega a los ${((first / SR) * 1000).toFixed(0)} ms`)
    map[name].push([+at.toFixed(4), +(n / SR).toFixed(4)])
    strip.push(x, new Float32Array(0.06 * SR))
    at += n / SR + 0.06
  }
}
const whole = new Float32Array(strip.reduce((s, x) => s + x.length, 0)); { let o = 0; for (const x of strip) { whole.set(x, o); o += x.length } }
write('hits', [whole], '128k')

// ————— bucles —————
const join2 = (parts, f) => { const F = Math.round(f * SR), n = parts.reduce((s, p) => s + p.length, 0) - F * (parts.length - 1), o = new Float32Array(n); let p0 = 0; parts.forEach((p, k) => { for (let i = 0; i < p.length; i++) { const a = k && i < F ? Math.sin((i / F) * Math.PI / 2) : 1, b = k < parts.length - 1 && i >= p.length - F ? Math.cos(((i - p.length + F) / F) * Math.PI / 2) : 1; o[p0 + i] += p[i] * a * b } p0 += p.length - F }); return o }
for (const [name, l] of Object.entries(LOOPS)) {
  const layers = []
  for (const parts of l.mix) { const c = []; for (let k = 0; k < l.ch; k++) { const p = []; for (const [id, s, d] of parts) p.push(cut((await load(id, l.ch))[k], s, d)); c.push(filter(filter(join2(p, 0.06), l.lo ?? 60, true), l.hi, false)) } const q = loud(c[0], 0.4); layers.push(c.map((x) => x.map((v) => v / q))) }
  const n = Math.min(...layers.map((c) => c[0].length)), mix = Array.from({ length: l.ch }, (_, k) => Float32Array.from({ length: n }, (_, i) => layers.reduce((s, c) => s + c[k][i], 0)))
  const g = rms(l.db) / loud(mix[0], 0.4)
  let pk = 0
  for (const c of mix) for (let i = 0; i < n; i++) { c[i] *= g; pk = Math.max(pk, Math.abs(c[i])) }
  console.log(`${name.padEnd(10)} bucle ${(n / SR).toFixed(1)} s  pico ${pk.toFixed(2)}`)
  write(name, mix, l.ch === 2 ? '96k' : '80k')
}
writeFileSync(join(out, 'hits.json'), JSON.stringify(map))
const used = new Set([...Object.values(HITS).flatMap((q) => q.slice(2).map((x) => x[0])), ...Object.values(LOOPS).flatMap((l) => l.mix.flat().map((x) => x[0]))])
for (const id of Object.keys(SOURCES)) if (!used.has(Number(id))) console.warn('sin usar', id)
writeFileSync(join(out, 'CREDITOS.md'), `# Quién grabó los ruidos\n\nTodas las grabaciones son de Freesound y están en el dominio público (CC0 1.0). Gracias.\n\n${[...used].map((id) => `- [${SOURCES[id][2]}](https://freesound.org/s/${id}/), de ${SOURCES[id][1]}`).join('\n')}\n`)
rmSync(join(out, 'tmp'), { recursive: true, force: true })
