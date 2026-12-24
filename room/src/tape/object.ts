/** La cinta como objeto: caja con bisagra, carátula plegada, casete con carretes que enrollan de verdad. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, Group, LatheGeometry, Material, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, Object3D, Quaternion, Vector2, Vector3, BoxGeometry, SRGBColorSpace } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { Look, ShellStyle, Surface } from '@shared/types'
import { Spring } from '../core/motion'
import { clearPlastic, material } from '../world/materials'
import { canvas, paperGrain, plasticGrain, smudges } from '../world/textures'
import { printOf } from './images'
import { HUB_R, packRadius, sideSeconds, type Side, type Tape } from './model'
import { CARD, LABEL, card, inside, label, type G, type Print } from './print'

let proto: { cassette: Object3D; case: Object3D } | null = null
export async function loadTapeModel() {
  const g = await new GLTFLoader().loadAsync('models/tape.glb')
  proto = { cassette: g.scene.getObjectByName('cassette')!, case: g.scene.getObjectByName('case')! }
  return proto
}

/** Casete dentro de su caja: tumbado, con el canto de la cinta hacia el lomo. */
export const IN_CASE = new Matrix4().makeRotationZ(-Math.PI / 2)
const HINGE = new Vector3(-0.33, 0, -0.065)
const HUBS = { L: -0.2125, R: 0.2125, y: 0.02 }

function plane(verts: number[], uv: number[]) {
  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(new Float32Array(verts), 3))
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.computeVertexNormals()
  return g
}
const U = (mm: number) => mm / CARD.w
const [X0, X1, Y] = [-0.3345, 0.3155, 0.508]
const [ZF, ZB] = [0.0695, -0.0575]
const GEO = {
  front: plane([X0, -Y, ZF, X1, -Y, ZF, X1, Y, ZF, X0, Y, ZF], [U(28.7), 0, 1, 0, 1, 1, U(28.7), 1]),
  spine: plane([X0, -Y, ZB, X0, -Y, ZF, X0, Y, ZF, X0, Y, ZB], [U(16), 0, U(28.7), 0, U(28.7), 1, U(16), 1]),
  flap: plane([X0 + 0.16, -Y, ZB, X0, -Y, ZB, X0, Y, ZB, X0 + 0.16, Y, ZB], [0, 0, U(16), 0, U(16), 1, 0, 1]),
  inFront: plane([X1, -Y, ZF - 0.001, X0, -Y, ZF - 0.001, X0, Y, ZF - 0.001, X1, Y, ZF - 0.001], [0, 0, U(65), 0, U(65), 1, 0, 1]),
  inSpine: plane([X0 + 0.001, -Y, ZF, X0 + 0.001, -Y, ZB, X0 + 0.001, Y, ZB, X0 + 0.001, Y, ZF], [U(70), 0, U(80), 0, U(80), 0.02, U(70), 0.02]),
  // anillo: por el centro del eje se tiene que ver a través
  pack: new LatheGeometry([[0.42, -0.0185], [1, -0.0185], [1, 0.0185], [0.42, 0.0185], [0.42, -0.0185]].map(([x, y]) => new Vector2(x, y)), 72),
  strand: new BoxGeometry(1, 0.0016, 0.038)
}
GEO.pack.rotateX(Math.PI / 2)

const packMat = (() => {
  let m: MeshPhysicalMaterial | null = null
  return () => {
    if (m) return m
    const [c, g] = canvas(512, 512)
    g.fillStyle = '#777'; g.fillRect(0, 0, 512, 512)
    // el torno reparte v a lo largo del radio: vetas finas = vueltas de cinta
    for (let y = 0; y < 512; y++) { g.fillStyle = `rgba(${Math.random() > 0.5 ? '255,255,255' : '0,0,0'},${Math.random() * 0.2})`; g.fillRect(0, y, 512, 1) }
    m = new MeshPhysicalMaterial({ color: 0x3d2217, roughness: 0.85, metalness: 0.1, roughnessMap: new CanvasTexture(c), envMapIntensity: 0.55 })
    return m
  }
})()

export function shellMaterial(style: ShellStyle, main: string) {
  const c = new Color(main), base = { roughness: 0.5, bumpMap: plasticGrain(), bumpScale: 0.18, roughnessMap: smudges() }
  const solid = (color: number | Color, o = {}) => new MeshStandardMaterial({ color, ...base, ...o })
  if (style === 'white') return solid(0xe9e4d8)
  if (style === 'color') return solid(c)
  if (style === 'metal') return solid(0xb9b6ae, { metalness: 0.85, roughness: 0.5, bumpScale: 0.05 })
  if (style === 'smoke' || style === 'clear' || style === 'glitter') {
    const m = clearPlastic({ color: style === 'smoke' ? 0x15130f : style === 'clear' ? 0xe4ecea : c.getHex(), opacity: style === 'smoke' ? 0.62 : style === 'clear' ? 0.09 : 0.42, roughness: 0.16 })
    m.depthWrite = true
    if (style === 'glitter') { m.metalness = 0.35; m.bumpMap = plasticGrain(); m.bumpScale = 2.4 }
    return m
  }
  return solid(0x1a1a1c)
}
export function trayMaterial(k: Look['tray'], main: string): Material {
  if (k === 'clear') return clearPlastic({ opacity: 0.16, color: 0xd9e2e0 })
  return new MeshStandardMaterial({ color: k === 'black' ? 0x131315 : k === 'white' ? 0xe6e1d5 : new Color(main), roughness: 0.38, roughnessMap: smudges() })
}

const PX = 14 // píxeles por milímetro de lo que se tiene en la mano
type Sheet = Surface | 'inside'

export class TapeObject {
  readonly case = new Group()
  readonly cassette = new Group()
  private lid!: Object3D
  readonly lidSpring = new Spring(0, 1.7, 0.72)
  private sheets: Record<Sheet, { g: G; tex: CanvasTexture; w: number; h: number; k: number }>
  private mats: Material[] = []
  private hubs: { L: Object3D; R: Object3D }
  private packs: { L: Mesh; R: Mesh }
  private strands: Mesh[] = []
  private folded!: Group
  private print: Print | null = null
  private shell!: Mesh
  private tray!: Mesh
  /** Segundos enrollados en el carrete derecho, medidos desde el principio de la cara A. */
  wound = 0
  private drawn = -1
  ready: Promise<void>

  constructor(public tape: Tape, public look: Look, private t: (k: string) => string) {
    if (!proto) throw new Error('modelo sin cargar')
    const sheet = (w: number, h: number, k: number, gltf = false) => {
      const [c, g] = canvas(Math.round(w * k), Math.round(h * k))
      const tex = new CanvasTexture(c)
      tex.colorSpace = SRGBColorSpace; tex.anisotropy = 16; tex.flipY = !gltf
      return { g, tex, w, h, k }
    }
    this.sheets = { card: sheet(CARD.w, CARD.h, PX), inside: sheet(CARD.w, CARD.h, 11), labelA: sheet(LABEL.w, LABEL.h, PX, true), labelB: sheet(LABEL.w, LABEL.h, PX, true) }

    // caja
    const c = proto.case.clone(true)
    this.lid = c.getObjectByName('lid')!
    this.tray = c.getObjectByName('tray') as Mesh
    c.getObjectByName('case_lo')?.removeFromParent()
    const clear = clearPlastic({ opacity: 0.07 })
    const lidMesh = c.getObjectByName('lid_clear') as Mesh
    lidMesh.material = clear
    lidMesh.renderOrder = 4
    this.mats.push(clear)
    const paper = (s: 'card' | 'inside') => { const m = new MeshPhysicalMaterial({ map: this.sheets[s].tex, roughness: 0.62, bumpMap: paperGrain(), bumpScale: 0.12, clearcoat: s === 'card' ? 0.35 : 0, clearcoatRoughness: 0.45 }); this.mats.push(m); return m }
    const out = paper('card'), inn = paper('inside'), folded = new Group()
    for (const [k, m] of [['front', out], ['spine', out], ['flap', out], ['inFront', inn], ['inSpine', inn]] as const) { const q = new Mesh(GEO[k], m); q.castShadow = k !== 'inFront' && k !== 'inSpine'; q.receiveShadow = true; q.name = 'jcard'; folded.add(q) }
    folded.position.copy(HINGE).negate()
    this.lid.add(folded)
    this.folded = folded
    this.case.add(c)

    // casete
    const k = proto.cassette.clone(true)
    this.shell = k.getObjectByName('shell') as Mesh
    const win = k.getObjectByName('shell_window') as Mesh
    win.material = clearPlastic({ opacity: 0.12, roughness: 0.1 })
    this.mats.push(win.material as Material)
    win.renderOrder = 2
    for (const [n, s] of [['labelA', 'labelA'], ['labelB', 'labelB']] as const) {
      const m = new MeshStandardMaterial({ map: this.sheets[s].tex, roughness: 0.7, transparent: true, alphaTest: 0.02, bumpMap: paperGrain(), bumpScale: 0.1, polygonOffset: true, polygonOffsetFactor: -1 })
      ;(k.getObjectByName(n) as Mesh).material = m
      this.mats.push(m)
    }
    for (const [n, m] of [['screws', 'steel'], ['hubL', 'hub'], ['hubR', 'hub'], ['guts', 'felt']] as const) k.getObjectByName(n)?.traverse((o) => { if ((o as Mesh).isMesh) (o as Mesh).material = material(((o as Mesh).material as Material).name || m, null) })
    this.hubs = { L: k.getObjectByName('hubL')!, R: k.getObjectByName('hubR')! }
    this.packs = { L: new Mesh(GEO.pack, packMat()), R: new Mesh(GEO.pack, packMat()) }
    for (const s of ['L', 'R'] as const) { this.packs[s].position.set(HUBS[s], HUBS.y, 0); this.packs[s].name = 'pack' + s; k.add(this.packs[s]) }
    for (let i = 0; i < 2; i++) { const m = new Mesh(GEO.strand, packMat()); this.strands.push(m); k.add(m) }
    this.cassette.add(k)
    for (const g of [this.case, this.cassette]) g.traverse((o) => { const m = o as Mesh; if (m.isMesh) { m.receiveShadow = true; if (!(m.material as Material).transparent) m.castShadow = true; m.userData.tape = this } })
    lidMesh.castShadow = false
    this.dress()
    this.ready = this.repaint()
    this.wind(0)
  }

  private dress() {
    const old = [this.shell.material, this.tray.material] as Material[]
    this.shell.material = shellMaterial(this.look.shell, this.look.colors[0])
    this.tray.material = trayMaterial(this.look.tray, this.look.colors[0])
    this.shell.renderOrder = (this.shell.material as Material).transparent ? 1 : 0
    for (const m of old) if (this.mats.includes(m)) { m.dispose(); this.mats.splice(this.mats.indexOf(m), 1) }
    this.mats.push(this.shell.material as Material, this.tray.material as Material)
  }

  /** Cambia el aspecto. `only` repinta una sola superficie, para dibujar en vivo. */
  async restyle(look: Look, only?: Surface) {
    const dress = look.shell !== this.look.shell || look.tray !== this.look.tray || look.colors[0] !== this.look.colors[0]
    this.look = look
    if (dress) this.dress()
    if (only && this.print) { this.print.look = look; this.paint(only) } else await this.repaint()
  }
  /** Pinta un aspecto sin adoptarlo: para mover piezas en vivo. */
  preview(look: Look, s: Surface) { if (!this.print) return; this.print.look = look; this.paint(s); this.print.look = this.look }
  async retape(tape: Tape) { this.tape = tape; await this.repaint() }

  async repaint() {
    this.print = await printOf(this.tape, this.look, 1024, this.t)
    this.print.look = this.look
    for (const s of ['card', 'inside', 'labelA', 'labelB'] as const) this.paint(s)
  }
  private paint(s: Sheet) {
    const { g, tex, k } = this.sheets[s], p = this.print!
    g.setTransform(k, 0, 0, k, 0, 0)
    if (s === 'card') card(g, p)
    else if (s === 'inside') inside(g, p)
    else label(g, p, s === 'labelA' ? 'a' : 'b')
    tex.needsUpdate = true
  }
  sheet(s: Surface) { return this.sheets[s] }
  get paper() { return this.print }
  /** La carátula está fuera de la caja, sobre la mesa. */
  set bare(v: boolean) { this.folded.visible = !v }
  /** Giro de los ejes tal y como se ven desde la cara que mira hacia fuera. */
  hubAngles(facing: Side) { const l = this.hubs.L.rotation.z, r = this.hubs.R.rotation.z; return facing === 'a' ? { l, r } : { l: -r, r: -l } }
  hub(s: 'L' | 'R') { return this.hubs[s] }
  get pics() { return this.print?.pics ?? new Map() }

  /** Enrolla hasta que el carrete derecho tenga `sec` segundos de cinta (contados en la cara A). */
  wind(sec: number) {
    this.wound = sec
    if (Math.abs(sec - this.drawn) < 0.002) return
    this.drawn = sec
    const L = sideSeconds(this.tape.length), len = this.tape.length, tau = ({ 46: 18, 60: 18, 74: 14, 90: 12, 100: 11, 110: 10, 120: 9 }[len] ?? Math.min(18, 1080 / len)) * 1e-5
    const rr = packRadius(sec, len), rl = packRadius(L - sec, len)
    this.packs.R.scale.set(rr, rr, 1); this.packs.L.scale.set(rl, rl, 1)
    const turn = (r: number) => (((r - HUB_R) / tau) * 2 * Math.PI) % (Math.PI * 2)
    // de izquierda a derecha, ambos ejes giran en el mismo sentido
    this.hubs.R.rotation.z = this.packs.R.rotation.z = turn(rr)
    this.hubs.L.rotation.z = this.packs.L.rotation.z = -turn(rl)
    // tramos libres entre cada bobina y su rodillo de esquina
    ;([[rl, -1], [rr, 1]] as const).forEach(([r, s], i) => {
      const cx = s * 0.2125, x1 = s * 0.455, y1 = -0.262, dx = x1 - cx, dy = y1 - HUBS.y, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx) + s * Math.acos(Math.min(1, r / d))
      const x0 = cx + Math.cos(a) * r, y0 = HUBS.y + Math.sin(a) * r, m = this.strands[i]
      m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.scale.x = Math.hypot(x1 - x0, y1 - y0); m.rotation.z = Math.atan2(y1 - y0, x1 - x0)
    })
  }
  /** Coloca la cinta según cara y posición sobre esa cara. */
  windSide(side: Side, pos: number) { this.wind(side === 'a' ? pos : sideSeconds(this.tape.length) - pos) }

  update(dt: number) {
    const a = this.lidSpring.step(dt)
    this.lid.rotation.y = -Math.max(-0.02, a)
  }
  get open() { return this.lidSpring.target > 0.5 }
  set open(v: boolean) { this.lidSpring.target = v ? 2.72 : 0 }

  dispose() {
    this.case.removeFromParent(); this.cassette.removeFromParent()
    for (const m of this.mats) m.dispose()
    for (const s of Object.values(this.sheets)) s.tex.dispose()
  }
}

/** Orientaciones habituales, para no repetir cuaterniones por ahí. */
export const POSE = {
  /** Tumbada en la estantería: lomo hacia quien mira, frente hacia arriba. */
  shelf: new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(new Vector3(0, 0, -1), new Vector3(-1, 0, 0), new Vector3(0, 1, 0))),
  front: new Quaternion(),
  back: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.PI)
}
