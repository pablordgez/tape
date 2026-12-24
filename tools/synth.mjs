// Sintetizador offline mínimo: compone piezas a partir de una semilla y las entrega en PCM estéreo.
export const SR = 44100

export function rng(seed) {
  let a = typeof seed === 'number' ? seed : [...String(seed)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261)
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
}
const hz = (m) => 440 * 2 ** ((m - 69) / 12)
const saw = (p) => 2 * (p - Math.floor(p + 0.5))

class Mix {
  constructor(sec) { this.n = Math.ceil(sec * SR); this.l = new Float32Array(this.n); this.r = new Float32Array(this.n); this.sl = new Float32Array(this.n); this.sr = new Float32Array(this.n) }
  add(i, v, pan, send) { if (i >= this.n || i < 0) return; const a = (pan + 1) * Math.PI / 4, L = v * Math.cos(a) * 1.3, R = v * Math.sin(a) * 1.3; this.l[i] += L; this.r[i] += R; this.sl[i] += L * send; this.sr[i] += R * send }
}
// voces
function pad(m, t, d, note, g, r, bright = 1) {
  const n = Math.floor(d * SR), s = Math.floor(t * SR), f = hz(note)
  const det = [-0.11, -0.04, 0.05, 0.12].map((c) => f * 2 ** (c / 12)), ph = det.map(() => r()), pan = [-0.7, 0.3, -0.3, 0.7], z = det.map(() => 0), z2 = det.map(() => 0)
  const at = 0.6 * SR, rl = 1.2 * SR
  for (let i = 0; i < n + rl; i++) {
    const e = Math.min(1, i / at) * (i > n ? Math.max(0, 1 - (i - n) / rl) : 1)
    const c = Math.min(0.5, (0.02 + 0.035 * bright * (0.6 + 0.4 * Math.sin(i / SR * 0.7 + note))))
    for (let k = 0; k < 4; k++) { ph[k] += det[k] / SR; const x = saw(ph[k]); z[k] += (x - z[k]) * c; z2[k] += (z[k] - z2[k]) * c; m.add(s + i, z2[k] * e * g, pan[k], 0.45) }
  }
}
function epiano(m, t, d, note, g, pan = 0) {
  const n = Math.floor((d + 1.2) * SR), s = Math.floor(t * SR), f = hz(note), w = 2 * Math.PI * f / SR
  for (let i = 0; i < n; i++) {
    const e = Math.exp(-i / SR * 2.0) * Math.min(1, i / 90) * (i > d * SR ? Math.exp(-(i - d * SR) / SR * 9) : 1)
    const mod = Math.sin(w * i * 14) * 0.16 * Math.exp(-i / SR * 9) + Math.sin(w * i) * 0.9 * e
    m.add(s + i, Math.sin(w * i + mod) * e * g, pan + 0.35 * Math.sin(i / SR * 5.2), 0.35)
  }
}
function bass(m, t, d, note, g, style) {
  const n = Math.floor(d * SR), s = Math.floor(t * SR), f = hz(note); let p = 0, z = 0, z2 = 0
  for (let i = 0; i < n + 900; i++) {
    p += f / SR
    const e = Math.min(1, i / 120) * (i > n ? 1 - (i - n) / 900 : 1) * (style === 'pluck' ? Math.exp(-i / SR * 4) : Math.exp(-i / SR * 0.8))
    const x = style === 'sub' ? Math.sin(2 * Math.PI * p) + 0.3 * Math.sin(4 * Math.PI * p) : saw(p) * 0.6 + (p % 1 < 0.5 ? 0.4 : -0.4)
    const c = style === 'sub' ? 0.5 : 0.03 + 0.12 * Math.exp(-i / SR * 7)
    z += (x - z) * c; z2 += (z - z2) * c
    m.add(s + i, z2 * e * g, 0, 0.03)
  }
}
function lead(m, t, d, note, g, r) {
  const n = Math.floor(d * SR), s = Math.floor(t * SR), f = hz(note); let p = 0, z = 0
  for (let i = 0; i < n + 6000; i++) {
    p += f * (1 + 0.006 * Math.sin(i / SR * 33) * Math.min(1, i / SR * 3)) / SR
    const e = Math.min(1, i / 700) * (i > n ? 1 - (i - n) / 6000 : 1)
    const x = (p % 1 < 0.5 ? 1 : -1) * 0.5 + saw(p * 1.003) * 0.5; z += (x - z) * 0.12
    m.add(s + i, z * e * g, 0.15, 0.6)
  }
}
function pluck(m, t, note, g, pan) {
  const n = Math.floor(0.7 * SR), s = Math.floor(t * SR), f = hz(note); let p = 0, z = 0
  for (let i = 0; i < n; i++) { p += f / SR; z += (saw(p) - z) * (0.05 + 0.4 * Math.exp(-i / SR * 14)); m.add(s + i, z * Math.exp(-i / SR * 6.5) * g, pan, 0.4) }
}
const drum = {
  kick(m, t, g) { const s = Math.floor(t * SR); let p = 0; for (let i = 0; i < SR * 0.35; i++) { p += (45 + 110 * Math.exp(-i / SR * 32)) / SR; m.add(s + i, Math.sin(2 * Math.PI * p) * Math.exp(-i / SR * 9) * g, 0, 0) } },
  snare(m, t, g, r) { const s = Math.floor(t * SR); let z = 0; for (let i = 0; i < SR * 0.3; i++) { const w = r() * 2 - 1; z += (w - z) * 0.55; m.add(s + i, ((w - z) * 0.9 * Math.exp(-i / SR * 15) + Math.sin(2 * Math.PI * 190 * i / SR) * Math.exp(-i / SR * 26) * 0.6) * g, 0.05, 0.4) } },
  hat(m, t, g, r, open) { const s = Math.floor(t * SR); let z = 0; for (let i = 0; i < SR * (open ? 0.25 : 0.06); i++) { const w = r() * 2 - 1; z += (w - z) * 0.75; m.add(s + i, (w - z) * Math.exp(-i / SR * (open ? 14 : 70)) * g, -0.3, 0.08) } },
  rim(m, t, g) { const s = Math.floor(t * SR); for (let i = 0; i < SR * 0.06; i++) m.add(s + i, (Math.sin(2 * Math.PI * 820 * i / SR) + Math.sin(2 * Math.PI * 1720 * i / SR) * 0.6) * Math.exp(-i / SR * 90) * g, 0.35, 0.3) }
}

function finish(m, wet, lofi) {
  // reverberación de cuatro peines y dos pasatodo por canal, más un eco
  for (const [dry, send, off] of [[m.l, m.sl, 0], [m.r, m.sr, 23]]) {
    const n = m.n, out = new Float32Array(n)
    for (const [d0, fb] of [[1557, .80], [1617, .79], [1491, .81], [1422, .82]]) { const d = d0 + off, b = new Float32Array(d); let j = 0, z = 0; for (let i = 0; i < n; i++) { const y = b[j]; z += (y - z) * 0.45; b[j] = send[i] + z * fb; out[i] += y * 0.25; if (++j >= d) j = 0 } }
    for (const d0 of [225, 556]) { const d = d0 + off, b = new Float32Array(d); let j = 0; for (let i = 0; i < n; i++) { const y = b[j], x = out[i]; b[j] = x + y * 0.5; out[i] = y - x * 0.5; if (++j >= d) j = 0 } }
    for (let i = 0; i < n; i++) dry[i] += out[i] * wet
  }
  let pk = 0
  for (const c of [m.l, m.r]) for (let i = 0; i < m.n; i++) pk = Math.max(pk, Math.abs(c[i]))
  const g = 1.5 / (pk || 1), nf = SR * 0.012, no = SR * 2.6
  let zl = 0, zr = 0
  for (let i = 0; i < m.n; i++) {
    const e = Math.min(1, i / nf) * Math.min(1, (m.n - i) / no)
    let a = Math.tanh(m.l[i] * g) * 0.86 * e, b = Math.tanh(m.r[i] * g) * 0.86 * e
    if (lofi) { zl += (a - zl) * 0.42; zr += (b - zr) * 0.42; a = zl; b = zr }
    m.l[i] = a; m.r[i] = b
  }
  return [m.l, m.r]
}

const PROG = [[0, 5, 3, 4], [5, 3, 0, 4], [0, 3, 5, 4], [3, 4, 2, 5], [0, 2, 3, 4], [5, 4, 3, 4]]
const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10] }

/** style: 'dusk' (sintetizadores lentos), 'drive' (motorik), 'lofi' (piano eléctrico y caja), 'drift' (sin batería) */
export function compose(seed, style, seconds) {
  const r = rng(seed), bpm = { dusk: 84, drive: 112, lofi: 76, drift: 60 }[style] + Math.floor(r() * 8)
  const beat = 60 / bpm, bar = beat * 4, m = new Mix(seconds)
  const key = 45 + Math.floor(r() * 9), sc = SCALE[style === 'drive' ? 'minor' : r() > 0.5 ? 'major' : 'dorian'], prog = PROG[Math.floor(r() * PROG.length)]
  const deg = (d, o = 0) => key + sc[((d % 7) + 7) % 7] + 12 * (Math.floor(d / 7) + o)
  const bars = Math.floor((seconds - 2.5) / bar)
  // una frase de melodía de dos compases que se repite con variaciones
  const motif = Array.from({ length: 6 }, (_, i) => ({ at: [0, 1.5, 2, 3, 4.5, 6][i], d: [1.4, .5, .9, 1.4, 1.4, 1.8][i], n: [4, 5, 7, 4, 2, 1][i] + Math.floor(r() * 3) - 1 }))
  for (let b = 0; b < bars; b++) {
    const t = b * bar, c = prog[Math.floor(b / (style === 'drift' ? 2 : 1)) % 4], sec = b / bars
    const full = sec > 0.16 && sec < 0.9, mid = sec > 0.42 && sec < 0.55
    const chord = [0, 2, 4, 6].map((x) => deg(c + x, 1))
    if (style !== 'lofi') { if (style !== 'drift' || b % 2 === 0) for (const n of chord.slice(0, 3)) pad(m, t, bar * (style === 'drift' ? 2 : 1) * 0.98, n, style === 'drive' ? 0.05 : 0.085, r, style === 'drift' ? 0.5 : 0.7 + sec) }
    if (style === 'lofi') { for (const [i, n] of chord.entries()) { epiano(m, t + i * 0.012, beat * 1.6, n, 0.085, -0.2); if (r() > 0.4) epiano(m, t + beat * 2.5 + i * 0.01, beat, n, 0.06, -0.2) } }
    if (style === 'drift' && r() > 0.3) epiano(m, t + beat * Math.floor(r() * 4), beat * 2, deg(c + 2 * Math.floor(r() * 5), 2), 0.09, r() - 0.5)
    if (style !== 'drift' && (full || b % 4 === 3 || style === 'lofi')) {
      if (style === 'drive') for (let i = 0; i < 8; i++) bass(m, t + i * beat / 2, beat * 0.42, deg(c, -1) + (i % 4 === 3 ? 12 : 0), 0.30, 'saw')
      else { bass(m, t, beat * 1.4, deg(c, -1), 0.34, 'sub'); bass(m, t + beat * 2.5, beat * 1.2, deg(c + (r() > 0.6 ? 4 : 0), -1), 0.28, 'sub') }
    }
    if (style === 'drive' || (style === 'dusk' && full)) for (let i = 0; i < 16; i++) if (style === 'drive' || i % 2 === 0) pluck(m, t + i * beat / 4, chord[[0, 1, 2, 3, 2, 1, 3, 2][i % 8]] + 12, 0.05 * (i % 4 === 0 ? 1.3 : 0.8) * (0.5 + sec), Math.sin(i * 1.7) * 0.7)
    if (style !== 'drift' && full && !mid) for (let i = 0; i < 4; i++) {
      const sw = style === 'lofi' ? beat * 0.06 : 0
      if (style === 'drive' || i % 2 === 0) drum.kick(m, t + i * beat, 0.5)
      if (style === 'lofi' && i === 2) drum.kick(m, t + (i + 0.5) * beat + sw, 0.32)
      if (i % 2 === 1) (style === 'lofi' ? drum.rim : drum.snare)(m, t + i * beat, style === 'lofi' ? 0.22 : 0.26, r)
      drum.hat(m, t + i * beat, 0.07, r); drum.hat(m, t + (i + 0.5) * beat + sw, 0.10, r, style === 'drive' && i === 3)
    }
    if ((style === 'dusk' || style === 'drive') && b % 2 === 0 && sec > 0.3 && sec < 0.92 && !(b % 8 === 6))
      for (const n of motif) if (r() > 0.12) lead(m, t + n.at * beat, n.d * beat * 0.9, deg(n.n + (b % 8 === 4 ? 1 : 0), 2), 0.042, r)
    if (style === 'lofi' && b % 2 === 1 && full) for (const n of motif.slice(0, 4)) if (r() > 0.25) epiano(m, t + n.at * beat * 0.5, beat * 0.6, deg(n.n, 2), 0.07, 0.35)
  }
  return finish(m, style === 'drift' ? 0.9 : 0.5, style === 'lofi')
}

export function wav([l, r]) {
  const n = l.length, b = Buffer.alloc(44 + n * 4)
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22)
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40)
  for (let i = 0; i < n; i++) { b.writeInt16LE(Math.max(-1, Math.min(1, l[i])) * 32767 | 0, 44 + i * 4); b.writeInt16LE(Math.max(-1, Math.min(1, r[i])) * 32767 | 0, 46 + i * 4) }
  return b
}
