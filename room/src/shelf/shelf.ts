/** La estantería: baldas de verdad por las que se deslizan las cintas. Solo existe en memoria lo que se ve. */
import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DataArrayTexture, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshPhysicalMaterial, Object3D, PlaneGeometry, Quaternion, Ray, RGBADepthPacking, RGBAFormat, SRGBColorSpace, Vector3 } from 'three'
import type { Look } from '@shared/types'
import { Spring, clamp, damp } from '../core/motion'
import { smudges } from '../world/textures'
import { printOf } from '../tape/images'
import { POSE } from '../tape/object'
import { FONTS } from '../tape/look'
import { CARD, spine } from '../tape/print'
import type { Tape } from '../tape/model'

export const RACK = { x: -2.6, y: 6.45, w: 8.3, h: 3.7, z: -2.29 }
const ROWS = 18, PITCH_Y = RACK.h / ROWS, PITCH_X = 1.162
const LEFT = RACK.x - RACK.w / 2, FRONT = RACK.z + 0.351
const TW = 768, TH = 96, LAYERS = 210, MAX = 210

interface Slot { i: number; layer: number; x: Spring; y: Spring; z: Spring; seen: boolean; delay: number }
export interface Mark { label: string; index: number }

export class Shelf {
  readonly group = new Group()
  private tapes: Tape[] = []
  private index = new Map<string, number>()
  private slots = new Map<string, Slot>()
  /** Cintas fuera de su sitio: dejan hueco. */
  readonly out = new Set<string>()
  private bodies: InstancedMesh
  private spines: InstancedMesh
  private layerAttr: InstancedBufferAttribute
  private tex: DataArrayTexture
  private free: number[] = Array.from({ length: LAYERS }, (_, i) => i)
  private layerOf = new Map<string, number>()
  private queue: { id: string; layer: number }[] = []
  private painting = 0
  private canvas: CanvasRenderingContext2D
  scroll = 0
  velocity = 0
  private goal: number | null = null
  dragging = false
  hover: string | null = null
  /** Sensación al pasar de una cinta a otra. */
  onTick: (() => void) | null = null
  private lastCol = 0
  private strip: { g: CanvasRenderingContext2D; tex: CanvasTexture; mesh: Mesh }
  private marks: Mark[] = []
  private stripKey = ''
  lookOf: (t: Tape) => Look = () => { throw new Error('sin aspecto') }

  constructor(model: Object3D, private t: (k: string) => string) {
    const lo = (model.getObjectByName('case_lo') as Mesh).geometry.clone()
    for (const k of Object.keys(lo.attributes)) if (!['position', 'normal'].includes(k)) lo.deleteAttribute(k)
    this.tex = new DataArrayTexture(new Uint8Array(TW * TH * 4 * LAYERS), TW, TH, LAYERS)
    Object.assign(this.tex, { format: RGBAFormat, colorSpace: SRGBColorSpace, magFilter: LinearFilter, minFilter: LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 12, needsUpdate: true })
    const c = document.createElement('canvas')
    c.width = TW; c.height = TH
    this.canvas = c.getContext('2d', { willReadFrequently: true })!

    const clip = { x0: { value: LEFT }, x1: { value: LEFT + RACK.w } }
    const cut = (s: { uniforms: Record<string, unknown>; vertexShader: string; fragmentShader: string }) => {
      Object.assign(s.uniforms, { clipX0: clip.x0, clipX1: clip.x1 })
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vX;').replace('#include <project_vertex>', '#include <project_vertex>\nvX = (modelMatrix * instanceMatrix * vec4(transformed, 1.0)).x;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vX; uniform float clipX0, clipX1;').replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nif (vX < clipX0 || vX > clipX1) discard;')
    }
    // las baldas y la luz del aplique dan sombra propia: oscurece hacia el fondo y hacia abajo
    const occlude = '#include <opaque_fragment>'
    const body = new MeshPhysicalMaterial({ color: 0xffffff, roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.12, envMapIntensity: 0.55 })
    body.onBeforeCompile = (s) => {
      cut(s)
      s.vertexShader = s.vertexShader.replace('varying float vX;', 'varying float vX; varying float vD;').replace('vX = (', 'vD = position.x; vX = (')
      s.fragmentShader = s.fragmentShader.replace('varying float vX;', 'varying float vX; varying float vD;').replace(occlude, `outgoingLight *= mix(0.12, 1.0, smoothstep(0.1, -0.34, vD));\n${occlude}`)
    }
    const quad = new BufferGeometry(), h = CARD.h / 200, d = CARD.spine / 200, x = -0.3512
    quad.setAttribute('position', new BufferAttribute(new Float32Array([x, h, -d, x, -h, -d, x, -h, d, x, h, d]), 3))
    quad.setAttribute('normal', new BufferAttribute(new Float32Array([-1, 0, 0, -1, 0, 0, -1, 0, 0, -1, 0, 0]), 3))
    quad.setAttribute('uv', new BufferAttribute(new Float32Array([0, 1, 1, 1, 1, 0, 0, 0]), 2))
    quad.setIndex([0, 1, 2, 0, 2, 3])
    const face = new MeshPhysicalMaterial({ roughness: 0.6, clearcoat: 0.7, clearcoatRoughness: 0.1, clearcoatRoughnessMap: smudges(), envMapIntensity: 0.6 })
    this.layerAttr = new InstancedBufferAttribute(new Float32Array(MAX), 1).setUsage(DynamicDrawUsage)
    quad.setAttribute('layer', this.layerAttr)
    face.onBeforeCompile = (s) => {
      cut(s)
      Object.assign(s.uniforms, { sheets: { value: this.tex } })
      s.vertexShader = s.vertexShader.replace('varying float vX;', 'varying float vX; attribute float layer; varying float vL; varying vec2 vS;').replace('vX = (', 'vL = layer; vS = uv; vX = (')
      s.fragmentShader = s.fragmentShader.replace('varying float vX;', 'varying float vX; varying float vL; varying vec2 vS; uniform highp sampler2DArray sheets;')
        .replace('#include <map_fragment>', 'diffuseColor.rgb *= texture(sheets, vec3(vS, floor(vL + 0.5))).rgb;')
        // borde del plástico de la caja
        .replace(occlude, `float e = min(min(vS.x*8.0, (1.0-vS.x)*8.0), min(vS.y, 1.0-vS.y)); outgoingLight *= mix(0.62, 1.0, smoothstep(0.0, 0.10, e));\n${occlude}`)
    }
    this.bodies = new InstancedMesh(lo, body, MAX)
    this.spines = new InstancedMesh(quad, face, MAX)
    const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
    depth.onBeforeCompile = cut
    this.bodies.customDepthMaterial = depth
    for (const m of [this.bodies, this.spines]) { m.frustumCulled = false; m.count = 0; m.instanceMatrix.setUsage(DynamicDrawUsage); m.receiveShadow = true; this.group.add(m) }
    this.bodies.castShadow = true
    this.bodies.setColorAt(0, new Color())

    // tira de índice bajo la balda: letras, años o colores según el orden
    const sc = document.createElement('canvas')
    sc.width = 2048; sc.height = 44
    const st = new CanvasTexture(sc)
    st.colorSpace = SRGBColorSpace; st.anisotropy = 8
    const mesh = new Mesh(new PlaneGeometry(RACK.w, (RACK.w * 44) / 2048), new MeshBasicMaterial({ map: st, transparent: true, toneMapped: true }))
    mesh.position.set(RACK.x, RACK.y - RACK.h / 2 - 0.11, -2.7 + 0.43 + 0.485)
    mesh.name = 'rackIndex'
    this.group.add(mesh)
    this.strip = { g: sc.getContext('2d')!, tex: st, mesh }
  }

  get cols() { return Math.ceil(this.tapes.length / ROWS) }
  get max() { return Math.max(0, this.cols * PITCH_X + 0.06 - RACK.w) }
  get list() { return this.tapes }
  get indexMesh() { return this.strip.mesh }

  /** Nueva colocación. Las cintas que ya se veían caminan a su nuevo hueco. */
  arrange(tapes: Tape[], marks: Mark[], keep = true) {
    this.tapes = tapes
    this.index = new Map(tapes.map((t, i) => [t.id, i]))
    this.marks = marks
    if (!keep) { this.goal = 0 }
    else if (this.scroll > this.max) this.goal = this.max
    for (const [id, s] of this.slots) {
      const i = this.index.get(id)
      if (i === undefined) { this.drop(id); continue }
      s.i = i
      s.x.target = this.xOf(i); s.y.target = this.yOf(i)
    }
    this.stripKey = ''
  }

  private xOf(i: number) { return Math.floor(i / ROWS) * PITCH_X + PITCH_X / 2 + 0.03 }
  private yOf(i: number) { return RACK.y + RACK.h / 2 - ((i % ROWS) + 1) * PITCH_Y + 0.009 + 0.0855 }

  private drop(id: string) { this.slots.delete(id) }

  private layerFor(id: string) {
    let l = this.layerOf.get(id)
    if (l !== undefined) return l
    if (this.free.length) l = this.free.pop()!
    else {
      // recicla la que lleve fuera de la vista
      for (const [k, v] of this.layerOf) if (!this.slots.has(k)) { this.layerOf.delete(k); l = v; break }
      if (l === undefined) return -1
    }
    this.layerOf.set(id, l)
    this.blank(l)
    this.queue.push({ id, layer: l })
    return l
  }
  private blank(l: number) { this.tex.image.data!.fill(38, l * TW * TH * 4, (l + 1) * TW * TH * 4); this.tex.addLayerUpdate(l); this.tex.needsUpdate = true }

  /** Vuelve a imprimir lomos cambiados. */
  refresh(id: string) { const l = this.layerOf.get(id); if (l !== undefined) this.queue.push({ id, layer: l }) }
  refreshAll() { for (const [id, layer] of this.layerOf) this.queue.push({ id, layer }) }

  private async paint(id: string, layer: number) {
    const i = this.index.get(id), tape = i === undefined ? null : this.tapes[i]
    if (!tape) return
    const p = await printOf(tape, this.lookOf(tape), 192, this.t)
    if (this.layerOf.get(id) !== layer) return
    const g = this.canvas, k = TW / CARD.h
    g.setTransform(k, 0, 0, TH / CARD.spine, 0, 0)
    spine(g, p)
    this.tex.image.data!.set(g.getImageData(0, 0, TW, TH).data, layer * TW * TH * 4)
    this.tex.addLayerUpdate(layer)
    this.tex.needsUpdate = true
  }

  // ——— gestos ———
  nudge(d: number) { this.scroll = clamp(this.scroll + d, -0.7, this.max + 0.7); this.goal = null }
  fling(v: number) { this.velocity = clamp(v, -60, 60); this.goal = null }
  scrollTo(x: number) { this.goal = clamp(x, 0, this.max); this.velocity = 0 }
  scrollToIndex(i: number) { this.scrollTo(this.xOf(i) - RACK.w / 2) }
  reveal(id: string) {
    const i = this.index.get(id)
    if (i === undefined) return
    const x = this.xOf(i) - (this.goal ?? this.scroll)
    if (x < PITCH_X * 0.6 || x > RACK.w - PITCH_X * 0.6) this.scrollToIndex(i)
  }
  /** Vecina en la cuadrícula, para el teclado. */
  neighbor(id: string | null, dx: number, dy: number) {
    if (!this.tapes.length) return null
    const i = id ? this.index.get(id) : undefined
    if (i === undefined) return this.tapes[clamp(Math.floor(this.scroll / PITCH_X) * ROWS + ROWS / 2, 0, this.tapes.length - 1)].id
    return this.tapes[clamp(i + dx * ROWS + dy, 0, this.tapes.length - 1)].id
  }

  /** Cinta bajo un rayo, sin geometría: la cuadrícula se resuelve con cuentas. */
  pick(ray: Ray): { id: string; distance: number; point: Vector3 } | null {
    if (ray.direction.z > -1e-4) return null
    const t = (FRONT - ray.origin.z) / ray.direction.z, p = ray.at(t, new Vector3())
    if (Math.abs(p.x - RACK.x) > RACK.w / 2 || Math.abs(p.y - RACK.y) > RACK.h / 2) return null
    for (const [id, s] of this.slots) if (!this.out.has(id) && Math.abs(p.x - (LEFT + s.x.value - this.scroll)) < 0.565 && Math.abs(p.y - s.y.value) < PITCH_Y / 2) return { id, distance: t, point: p }
    return null
  }
  inside(ray: Ray) {
    const t = (FRONT - ray.origin.z) / ray.direction.z, p = ray.at(t, new Vector3())
    return Math.abs(p.x - RACK.x) < RACK.w / 2 + 0.2 && Math.abs(p.y - RACK.y) < RACK.h / 2 + 0.3
  }
  /** Marca del índice más cercana al punto señalado. */
  markAt(ray: Ray) {
    const k = (this.strip.mesh.position.z - ray.origin.z) / ray.direction.z, x = ray.origin.x + ray.direction.x * k - LEFT, n = this.placed.reduce<{ d: number; m: Mark | null }>((b, q) => (Math.abs(q.x - x) < b.d ? { d: Math.abs(q.x - x), m: q.m } : b), { d: 1e9, m: null })
    return n.m
  }
  private placed: { x: number; m: Mark }[] = []

  /** Transformación de una cinta en su sitio, para que la mano la coja sin salto. */
  pose(id: string, p: Vector3, q: Quaternion) {
    const i = this.index.get(id) ?? 0, s = this.slots.get(id)
    p.set(LEFT + (s?.x.value ?? this.xOf(i)) - this.scroll, s?.y.value ?? this.yOf(i), RACK.z + (s?.z.value ?? 0))
    q.copy(POSE.shelf)
    return Math.abs(p.x - RACK.x) < RACK.w / 2 + 0.4
  }

  update(dt: number) {
    if (this.goal !== null) { this.scroll += (this.goal - this.scroll) * damp(7, dt); if (Math.abs(this.goal - this.scroll) < 0.001) { this.scroll = this.goal; this.goal = null } }
    else if (!this.dragging) {
      this.scroll += this.velocity * dt
      this.velocity *= Math.exp(-3.2 * dt)
      // topes con rebote
      const over = this.scroll < 0 ? this.scroll : this.scroll > this.max ? this.scroll - this.max : 0
      if (over) { this.velocity *= Math.exp(-14 * dt); this.scroll -= over * damp(12, dt) }
    }
    const col = Math.floor(this.scroll / PITCH_X + 0.5)
    if (col !== this.lastCol) { this.lastCol = col; this.onTick?.() }

    const c0 = Math.max(0, Math.floor(this.scroll / PITCH_X) - 1), c1 = Math.ceil((this.scroll + RACK.w) / PITCH_X) + 1
    const i0 = c0 * ROWS, i1 = Math.min(this.tapes.length, c1 * ROWS)
    // antes de dar láminas nuevas, recupera las de quienes ya no se ven
    for (const [id, s] of this.slots) { s.seen = false; if ((s.i < i0 || s.i >= i1) && s.x.settled) this.drop(id) }
    let born = 0
    for (let i = i0; i < i1; i++) {
      const id = this.tapes[i].id
      let s = this.slots.get(id)
      if (!s) {
        const fresh = this.fresh.has(id)
        s = { i, layer: 0, x: new Spring(this.xOf(i), 1.5, 0.85), y: new Spring(this.yOf(i), 1.5, 0.85), z: new Spring(0, 3.4, 0.7), seen: true, delay: 0 }
        if (fresh) { this.fresh.delete(id); s.z.set(1.6); s.z.target = 0; s.z.freq = 1.6; s.delay = born++ * 0.025 }
        this.slots.set(id, s)
      }
      const layer = this.layerFor(id)
      if (layer < 0) { this.slots.delete(id); continue }
      s.layer = layer
      s.seen = true
    }
    const m = new Matrix4(), v = new Vector3(), one = new Vector3(1, 1, 1), col3 = new Color()
    let n = 0
    for (const [id, s] of this.slots) {
      if (!s.seen && s.x.settled) { this.drop(id); continue }
      if (s.delay > 0) { s.delay -= dt; continue }
      s.z.target = this.hover === id ? 0.17 : 0
      s.x.step(dt); s.y.step(dt); s.z.step(dt)
      if (this.out.has(id) || n >= MAX) continue
      v.set(LEFT + s.x.value - this.scroll, s.y.value, RACK.z + s.z.value)
      m.compose(v, POSE.shelf, one)
      this.bodies.setMatrixAt(n, m); this.spines.setMatrixAt(n, m)
      this.bodies.setColorAt(n, col3.set(this.edge(id)))
      this.layerAttr.array[n] = s.layer
      n++
    }
    this.bodies.count = this.spines.count = n
    this.bodies.instanceMatrix.needsUpdate = this.spines.instanceMatrix.needsUpdate = this.layerAttr.needsUpdate = true
    if (this.bodies.instanceColor) this.bodies.instanceColor.needsUpdate = true
    while (this.painting < 6 && this.queue.length) {
      // primero lo último que apareció; lo que ya salió de la vista no se imprime
      const { id, layer } = this.queue.pop()!
      if (this.layerOf.get(id) !== layer) continue
      if (!this.slots.has(id)) { this.layerOf.delete(id); this.free.push(layer); continue }
      this.painting++
      void this.paint(id, layer).finally(() => { this.painting-- })
    }
    this.drawStrip()
  }
  /** Recién llegadas: entran deslizándose. */
  readonly fresh = new Set<string>()
  /** Atenúa la estantería mientras se mira otra cosa. */
  dim(k: number) { (this.bodies.material as MeshPhysicalMaterial).color.setScalar(k * 0.62); (this.spines.material as MeshPhysicalMaterial).color.setScalar(k) }
  private edges = new Map<string, string>()
  private edge(id: string) {
    let e = this.edges.get(id)
    if (!e) { const i = this.index.get(id); e = i === undefined ? '#777' : this.lookOf(this.tapes[i]).colors[2]; this.edges.set(id, e) }
    return e
  }

  private drawStrip() {
    const key = `${this.marks.length}|${this.marks[0]?.label}|${this.max.toFixed(1)}|${Math.round(this.scroll * 6)}`
    if (key === this.stripKey) return
    this.stripKey = key
    const { g, tex } = this.strip, W = 2048, H = 44
    g.clearRect(0, 0, W, H)
    this.placed = []
    if (!this.marks.length) { tex.needsUpdate = true; return }
    ;(g as any).fontStretch = 'normal'
    g.font = `700 27px ${FONTS.archivo.css}`; g.textAlign = 'center'; g.textBaseline = 'middle'
    const n = this.marks.length, step = Math.min(120, (W - 80) / n), start = W / 2 - ((n - 1) * step) / 2
    const a = Math.floor(this.scroll / PITCH_X) * ROWS, b = Math.ceil((this.scroll + RACK.w) / PITCH_X) * ROWS
    this.marks.forEach((m, i) => {
      const x = start + i * step, end = this.marks[i + 1]?.index ?? this.tapes.length, on = m.index < b && end > a
      this.placed.push({ x: (x / W) * RACK.w, m })
      if (m.label.startsWith('#')) { g.globalAlpha = on ? 1 : 0.45; g.fillStyle = m.label; g.beginPath(); g.arc(x, H / 2, on ? 13 : 10, 0, 7); g.fill() }
      else { g.globalAlpha = on ? 1 : 0.42; g.fillStyle = on ? '#ffd9a0' : '#e8c9a0'; g.fillText(m.label, x, H / 2 + 1, step * 0.92) }
    })
    g.globalAlpha = 1
    tex.needsUpdate = true
  }
}
