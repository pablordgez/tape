/** Pantalla fluorescente de la pletina: niveles, pista, tiempo y estado. */
import { CanvasTexture, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Color } from 'three'
import type { Settings } from '@shared/types'
import { clamp } from '../core/motion'
import { FONTS } from '../tape/look'
import { mmss, used } from '../tape/model'
import { canvas } from '../world/textures'
import type { Player } from './player'

const W = 1080, H = 664, CY = '#7ff5e4', DIM = 'rgba(127,245,228,.035)', RED = '#ff6a48', AM = '#ffc56b'

export class Vfd {
  readonly mesh: Mesh
  private g: CanvasRenderingContext2D
  private tex: CanvasTexture
  private hold = [0, 0]
  private lv = [0, 0]
  private acc = 0
  private scroll = 0
  private notice: { text: string; until: number } | null = null
  on = 1

  constructor(private player: Player, private settings: () => Settings) {
    const [c, g] = canvas(W, H)
    this.g = g
    this.tex = new CanvasTexture(c)
    this.tex.colorSpace = SRGBColorSpace; this.tex.anisotropy = 8
    this.mesh = new Mesh(new PlaneGeometry(1.3, 0.8), new MeshBasicMaterial({ map: this.tex, transparent: true, color: new Color(2.1, 2.1, 2.1), depthWrite: false }))
    this.mesh.name = 'vfd'
  }

  say(text: string, sec = 3) { this.notice = { text, until: performance.now() + sec * 1000 } }

  update(dt: number, l: number, r: number) {
    for (const [i, v] of [l, r].entries()) {
      const db = v > 1e-5 ? 20 * Math.log10(v) + 3 : -60, x = clamp((db + 42) / 45)
      this.lv[i] += (x - this.lv[i]) * (x > this.lv[i] ? 0.65 : 1 - Math.exp(-dt * 9))
      this.hold[i] = Math.max(x, this.hold[i] - dt * 0.35)
    }
    this.acc += dt
    this.scroll += dt * 60
    if (this.acc < 1 / 30) return
    this.acc = 0
    this.draw()
    this.tex.needsUpdate = true
  }

  private text(s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', w = 600, stretch = 'normal') {
    const g = this.g
    ;(g as any).fontStretch = stretch
    g.font = `${w} ${size}px ${FONTS.archivo.css}`; g.fillStyle = color; g.textAlign = align
    g.fillText(s, x, y)
  }

  private draw() {
    const g = this.g, p = this.player, s = this.settings(), b = p.bay, t = p.tape
    g.clearRect(0, 0, W, H)
    if (this.on < 0.02) return
    g.globalAlpha = this.on
    g.textBaseline = 'alphabetic'
    // barras de nivel
    const N = 34, x0 = 84, bw = 26, gap = 3
    ;['L', 'R'].forEach((c, i) => {
      const y = 28 + i * 50
      this.text(c, 34, y + 33, 34, CY, 'left', 700)
      const lit = Math.round(this.lv[i] * N), pk = Math.round(this.hold[i] * N) - 1
      for (let k = 0; k < N; k++) { const hot = k >= N - 7; g.fillStyle = k < lit || (k === pk && pk > 0) ? (hot ? RED : CY) : hot ? 'rgba(255,106,72,.05)' : DIM; g.fillRect(x0 + k * (bw + gap), y, bw, 38) }
    })
    ;['-40', '-20', '-10', '-5', '0', '+3'].forEach((v, i) => this.text(v, [84, 470, 680, 800, 930, 1040][i], 152, 24, i > 3 ? RED : CY, i ? 'center' : 'left', 550))

    // indicadores
    const flag = (txt: string, x: number, on: boolean, col = CY) => this.text(txt, x, 214, 30, on ? col : DIM, 'left', 700)
    flag('REC', 34, !!p.rec, RED)
    flag('TAPE', 124, s.tapeSound, AM); flag('CLEAN', 226, !s.tapeSound)
    flag(['', 'I', 'II', '', 'IV'][s.tapeType], 356, s.tapeSound, AM)
    flag('HI-DUB', 440, !!p.rec?.fast, RED)
    flag('◀', 590, p.motion !== 'stop' && b?.side === 'b'); flag('▶', 640, p.motion !== 'stop' && b?.side === 'a')
    flag('A', 720, b?.id === 'A' && !!t); flag('B', 764, b?.id === 'B' && !!t); flag('WM', 806, b?.id === 'W' && !!t)
    this.text({ one: '⇥', both: '⇄', loop: '∞' }[s.reverse], 1040, 216, 38, CY, 'right', 700)
    g.fillStyle = DIM; g.fillRect(34, 236, W - 68, 3)

    // título: se desplaza si no cabe
    const note = this.notice && performance.now() < this.notice.until ? this.notice.text : null
    if (!note) this.notice = null
    const cut = p.current, idx = b?.tape ? b.tape.sides[b.side].indexOf(cut!) : -1
    const line = note ?? (p.rec ? `● ${p.rec.track.title}` : cut ? cut.track.title : t ? t.title : 'NO TAPE')
    ;(g as any).fontStretch = 'normal'
    g.font = `650 78px ${FONTS.archivo.css}`; g.fillStyle = note ? AM : CY; g.textAlign = 'left'
    const tw = g.measureText(line).width, room = W - 68
    g.save(); g.beginPath(); g.rect(34, 250, room, 110); g.clip()
    if (tw > room) { const loop = tw + 140, o = this.scroll % loop; g.fillText(line, 34 - o, 332); g.fillText(line, 34 - o + loop, 332) } else g.fillText(line, 34, 332)
    g.restore()
    this.text(note ? '' : (cut?.track.artist ?? t?.artist ?? '').toUpperCase().slice(0, 44), 36, 392, 36, CY, 'left', 550)

    // tiempo y contador
    const seg = (txt: string, x: number, y: number, z: number, col: string, ghost: string) => { g.font = `700 ${z}px 'DSEG7 Classic'`; g.textAlign = 'right'; g.fillStyle = 'rgba(127,245,228,.022)'; g.fillText(ghost, x, y); g.fillStyle = col; g.fillText(txt, x, y) }
    const pos = b?.tape ? b.pos : 0
    const el = p.rec ? p.rec.at + p.rec.done * p.rec.track.duration : cut ? pos - cut.start : 0
    seg(t ? mmss(el).padStart(5, '!') : '--:--', 470, 596, 112, p.rec ? RED : CY, '88:88')
    this.text('SIDE', 540, 470, 30, CY, 'left', 600); this.text(t ? b!.side.toUpperCase()   : '–', 540, 590, 112, CY, 'left', 800, 'expanded')
    this.text('TRACK', 680, 470, 30, CY, 'left', 600)
    seg(idx >= 0 ? String(idx + 1).padStart(2, '!') : '--', 812, 590, 78, CY, '88')
    this.text('REMAIN', 1046, 470, 30, CY, 'right', 600)
    seg(b?.tape ? mmss(Math.max(0, used(b.tape.sides[b.side]) - pos)).padStart(5, '!') : '--:--', 1046, 590, 58, CY, '88:88')
    // avance de la cara
    if (b?.tape) {
      const L = Math.max(1, (b.tape.length / 2) * 60), bx = 36, bl = W - 72
      g.fillStyle = DIM; g.fillRect(bx, 630, bl, 10)
      for (const c of b.tape.sides[b.side]) { g.fillStyle = c === cut ? CY : 'rgba(127,245,228,.2)'; g.fillRect(bx + (c.start / L) * bl, 630, Math.max(2, ((c.end - c.start) / L) * bl - 3), 10) }
      g.fillStyle = AM; g.fillRect(bx + (pos / L) * bl - 2, 622, 5, 26)
    }
    g.globalAlpha = 1
  }
}
