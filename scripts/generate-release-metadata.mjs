import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'

const pnpm = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const runJson = (args) => JSON.parse(execFileSync(pnpm, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, shell: process.platform === 'win32' }))
const licenses = runJson(['licenses', 'list', '--prod', '--json'])
const dependencyTrees = runJson(['list', '--prod', '--json', '--depth', 'Infinity'])
const cargoExecutable = process.env.CARGO || join(homedir(), '.cargo', 'bin', process.platform === 'win32' ? 'cargo.exe' : 'cargo')
const cargoMetadata = JSON.parse(execFileSync(existsSync(cargoExecutable) ? cargoExecutable : 'cargo', ['metadata', '--format-version', '1', '--locked'], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 }))
const application = JSON.parse(await readFile('package.json', 'utf8'))
const packages = new Map()

for (const [license, entries] of Object.entries(licenses)) {
  for (const entry of entries) {
    for (const version of entry.versions ?? []) {
      const key = `npm:${entry.name}@${version}`
      packages.set(key, { ecosystem: 'npm', name: entry.name, version, license, homepage: entry.homepage || undefined })
    }
  }
}

for (const item of cargoMetadata.packages ?? []) {
  if (!item.source) continue
  const key = `cargo:${item.name}@${item.version}`
  packages.set(key, { ecosystem: 'cargo', name: item.name, version: item.version, license: item.license || 'Unknown', homepage: item.homepage || item.repository || undefined })
}

const components = [...packages.values()].sort((left, right) => left.name.localeCompare(right.name) || left.version.localeCompare(right.version))
const notice = [
  '# Tape third-party notices',
  '',
  'Generated from the production dependency graph. This inventory identifies bundled open-source components; consult each linked project for its full license text.',
  '',
  ...components.map((component) => `- [${component.ecosystem}] ${component.name} ${component.version} — ${component.license}${component.homepage ? ` — ${component.homepage}` : ''}`),
  ''
].join('\n')

const serialSeed = JSON.stringify({ dependencyTrees, cargoPackages: cargoMetadata.packages?.map(({ name, version, source }) => ({ name, version, source })) })
const bom = {
  bomFormat: 'CycloneDX',
  specVersion: '1.5',
  serialNumber: `urn:uuid:${createHash('sha256').update(serialSeed).digest('hex').slice(0, 8)}-0000-4000-8000-${createHash('sha256').update(serialSeed).digest('hex').slice(8, 20)}`,
  version: 1,
  metadata: {
    timestamp: new Date().toISOString(),
    component: { type: 'application', name: 'Tape', version: application.version },
    tools: { components: [{ type: 'application', name: 'Tape release metadata generator', version: '1' }] }
  },
  components: components.map((component) => ({
    type: 'library',
    'bom-ref': `pkg:${component.ecosystem}/${encodeURIComponent(component.name)}@${component.version}`,
    name: component.name,
    version: component.version,
    purl: `pkg:${component.ecosystem}/${encodeURIComponent(component.name)}@${component.version}`,
    licenses: [{ expression: component.license }],
    ...(component.homepage ? { externalReferences: [{ type: 'website', url: component.homepage }] } : {})
  }))
}

await mkdir('build/release', { recursive: true })
await writeFile('build/release/THIRD_PARTY_NOTICES.md', notice)
await writeFile('build/release/tape.cdx.json', `${JSON.stringify(bom, null, 2)}\n`)
console.log(`Release metadata covers ${components.length} production packages.`)
