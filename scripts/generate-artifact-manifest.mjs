import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import { basename, join, relative, resolve } from 'node:path'

const projectRoot = resolve('.')
const releaseRoot = join(projectRoot, 'release')
const metadataRoot = join(projectRoot, 'build', 'release')
const manifestPath = join(releaseRoot, 'tape-release-manifest.json')
const application = JSON.parse(await readFile(join(projectRoot, 'package.json'), 'utf8'))
const updateUrl = process.env.TAPE_UPDATE_URL

await mkdir(releaseRoot, { recursive: true })
for (const name of ['THIRD_PARTY_NOTICES.md', 'tape.cdx.json']) {
  await copyFile(join(metadataRoot, name), join(releaseRoot, name))
}

const platformArtifact = {
  win32: (name) => /\.exe(?:\.blockmap)?$/i.test(name) || /^latest\.ya?ml$/i.test(name),
  darwin: (name) => /\.(?:dmg|zip)(?:\.blockmap)?$/i.test(name) || /^latest-mac\.ya?ml$/i.test(name),
  linux: (name) => /\.(?:AppImage|flatpak)(?:\.blockmap)?$/i.test(name) || /^latest-linux\.ya?ml$/i.test(name)
}[process.platform] ?? (() => false)
const publishable = (name) => platformArtifact(name) || ['THIRD_PARTY_NOTICES.md', 'tape.cdx.json'].includes(name)

const entries = []
for (const name of (await readdir(releaseRoot)).filter(publishable).sort()) {
  const path = join(releaseRoot, name)
  const info = await stat(path)
  if (!info.isFile()) continue
  const bytes = await readFile(path)
  entries.push({
    path: relative(projectRoot, path).replaceAll('\\', '/'),
    bytes: info.size,
    sha256: createHash('sha256').update(bytes).digest('hex').toUpperCase()
  })
}

if (!entries.some((entry) => entry.path.endsWith('THIRD_PARTY_NOTICES.md'))) throw new Error('Release notices are missing.')
if (!entries.some((entry) => entry.path.endsWith('tape.cdx.json'))) throw new Error('Release SBOM is missing.')
if (!entries.some((entry) => /\.(?:exe|dmg|zip|AppImage|flatpak)$/i.test(basename(entry.path)))) throw new Error('No distributable application artifact was found.')

const manifest = {
  schemaVersion: 1,
  generatedAt: new Date().toISOString(),
  application: { name: application.desktopName ?? application.name, version: application.version },
  build: { platform: process.platform, architecture: process.arch },
  ...(updateUrl ? { updateChannel: updateUrl } : {}),
  artifacts: entries
}
await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')
console.log(`Release manifest covers ${entries.length} immutable artifacts: ${manifestPath}`)
