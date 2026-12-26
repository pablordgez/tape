// Reúne las licencias de todo lo que acaba dentro de la aplicación en THIRD_PARTY_NOTICES.txt.
import { existsSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

const root = join(import.meta.dirname, '..'), found = new Map()
const json = (d) => JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'))
/** Busca un paquete como lo haría Node, subiendo desde quien lo pide. */
const locate = (from, name) => { for (let d = from; ; d = dirname(d)) { const p = join(d, 'node_modules', name); if (existsSync(join(p, 'package.json'))) return realpathSync(p); if (dirname(d) === d) return null } }
const visit = (from, deps = {}) => {
  for (const name of Object.keys(deps)) {
    // los tipos no llegan al ejecutable
    const dir = name.startsWith('@types/') ? null : locate(from, name)
    if (!dir) continue
    const p = json(dir), id = `${p.name} ${p.version}`
    if (found.has(id)) continue
    const f = readdirSync(dir).find((f) => /^(licen[cs]e|copying)/i.test(f))
    const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url
    found.set(id, { license: p.license ?? '?', url: p.homepage ?? repo ?? '', text: f ? readFileSync(join(dir, f), 'utf8').replace(/\r\n/g, '\n').trim() : '' })
    if (!f) console.log('sin archivo de licencia:', id, p.license)
    visit(dir, p.dependencies)
  }
}
visit(root, json(root).dependencies)
const rule = '='.repeat(78)
const parts = [...found].sort(([a], [b]) => a.localeCompare(b)).map(([id, l]) => `${rule}\n${id}\nLicense: ${l.license}\n${l.url}\n${rule}\n\n${l.text || `Released under the ${l.license} license.`}\n`)
writeFileSync(join(root, 'THIRD_PARTY_NOTICES.txt'), `Tape includes the following third-party software and fonts.\nElectron and Chromium notices are in LICENSE.electron.txt and LICENSES.chromium.html, next to the application.\n\n${parts.join('\n')}`)
console.log(found.size, 'paquetes')
