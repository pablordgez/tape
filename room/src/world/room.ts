import { BufferGeometry, Group, Mesh, MeshStandardMaterial, Object3D, NoColorSpace, TextureLoader } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { Atlas, lm, material } from './materials'

/** El cuarto exportado de Blender: nodos por nombre, vestidos con los materiales de la app. */
export class Room {
  readonly root = new Group()
  readonly nodes = new Map<string, Object3D>()

  static async load() {
    const r = new Room()
    const tl = new TextureLoader()
    const tex = async (n: string) => { const t = await tl.loadAsync(`models/${n}.webp`); t.colorSpace = NoColorSpace; t.flipY = false; t.anisotropy = 4; return t }
    const [gltf, atlas, aa, ab, fa, fb] = await Promise.all([
      new GLTFLoader().loadAsync('models/room.glb'),
      fetch('models/atlas.json').then((x) => x.json() as Promise<Record<string, Atlas>>),
      tex('lm_arch_0'), tex('lm_arch_1'), tex('lm_furn_0'), tex('lm_furn_1')
    ])
    lm.arch.a.value = aa; lm.arch.b.value = ab; lm.furn.a.value = fa; lm.furn.b.value = fb
    const known = new Map(Object.entries(atlas).map(([k, v]) => [k.replaceAll('.', ''), v]))
    gltf.scene.traverse((o) => {
      const name = o.name.replaceAll('.', '')
      r.nodes.set(name, o)
      if (!(o as Mesh).isMesh) return
      const m = o as Mesh<BufferGeometry, MeshStandardMaterial>
      // las primitivas multi-material cuelgan de un grupo que lleva el nombre del objeto
      const owner = known.has(name) ? name : o.parent?.name.replaceAll('.', '') ?? ''
      const at = (known.get(owner) ?? null) as Atlas
      if (at && m.geometry.attributes.uv1) m.geometry.setAttribute('lmuv', m.geometry.attributes.uv1)
      m.geometry.deleteAttribute('uv1')
      m.material = material(m.material.name, at && m.geometry.attributes.lmuv ? at : null, m.material) as MeshStandardMaterial
      m.castShadow = !/^(wall|floor|top|skirting|doorglass|meter_glass|wm_doorglass|tv_screen|lamp|deck_glass)/.test(owner || name)
      m.receiveShadow = true
      m.matrixAutoUpdate = true
    })
    r.root.add(gltf.scene)
    return r
  }

  get<T extends Object3D = Object3D>(name: string) {
    const o = this.nodes.get(name)
    if (!o) throw new Error(`Falta el nodo "${name}" en room.glb`)
    return o as T
  }

  /** Primer mesh del nodo, tenga o no primitivas anidadas. */
  mesh(name: string) {
    const o = this.get(name)
    if ((o as Mesh).isMesh) return o as Mesh<BufferGeometry, MeshStandardMaterial>
    let f: Mesh | null = null
    o.traverse((c) => { if (!f && (c as Mesh).isMesh) f = c as Mesh })
    return f! as Mesh<BufferGeometry, MeshStandardMaterial>
  }
}
