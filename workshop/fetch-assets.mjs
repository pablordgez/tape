// Descarga los materiales y modelos CC0 de Poly Haven que usa el taller de Blender.
import { mkdir, writeFile, access } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), 'src-assets')
const textures = { walnut_veneer_02: '2k', beige_wall_001: '2k', herringbone_parquet: '2k', hessian_380: '1k', leather_white: '1k' }
const models = { potted_plant_02: '1k', desk_lamp_arm_01: '1k' }

const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${r.status} ${url}`); return r }
const save = async (url, path) => {
  try { await access(path); return } catch {}
  await mkdir(dirname(path), { recursive: true })
  await writeFile(path, Buffer.from(await (await get(url)).arrayBuffer()))
  console.log(path.slice(root.length + 1))
}
for (const [name, res] of Object.entries(textures)) {
  const files = await (await get(`https://api.polyhaven.com/files/${name}`)).json()
  for (const map of ['Diffuse', 'Rough', 'nor_gl']) {
    const entry = files[map]?.[res]?.jpg
    if (entry) await save(entry.url, join(root, name, `${map}.jpg`))
  }
}
for (const [name, res] of Object.entries(models)) {
  const files = await (await get(`https://api.polyhaven.com/files/${name}`)).json()
  const entry = files.gltf[res].gltf
  await save(entry.url, join(root, name, `${name}.gltf`))
  for (const [rel, f] of Object.entries(entry.include)) await save(f.url, join(root, name, rel))
}
