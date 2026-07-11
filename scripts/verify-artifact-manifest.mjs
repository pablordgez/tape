import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { readFile, stat } from 'node:fs/promises'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'

const projectRoot = resolve('.')
const manifestPath = resolve(process.argv.find((value) => value.startsWith('--manifest='))?.slice(11) ?? 'release/tape-release-manifest.json')
const requireSignatures = process.argv.includes('--require-signatures')
const requireReleaseChannel = process.argv.includes('--require-release-channel')
const manifest = JSON.parse(await readFile(manifestPath, 'utf8'))
const application = JSON.parse(await readFile(resolve('package.json'), 'utf8'))

if (manifest.schemaVersion !== 1 || !Array.isArray(manifest.artifacts) || !manifest.artifacts.length) throw new Error('Invalid or empty Tape release manifest.')
if (manifest.application?.version !== application.version) throw new Error(`Manifest version ${manifest.application?.version ?? 'missing'} does not match package version ${application.version}.`)
if (requireReleaseChannel) {
  let update
  try { update = new URL(manifest.updateChannel) } catch { throw new Error('Release manifest does not contain a valid update channel URL.') }
  if (update.protocol !== 'https:' || update.username || update.password || update.search || update.hash) throw new Error('Release manifest does not contain a credential-free HTTPS update channel.')
  if (!manifest.artifacts.some((entry) => /^latest(?:-.+)?\.ya?ml$/i.test(basename(entry.path)))) throw new Error('Release-channel metadata is missing from the immutable artifact set.')
}

const manifestDirectory = dirname(manifestPath)
const seen = new Set()
for (const entry of manifest.artifacts) {
  if (!entry || typeof entry.path !== 'string' || !Number.isSafeInteger(entry.bytes) || entry.bytes < 0 || !/^[A-F0-9]{64}$/.test(entry.sha256)) throw new Error('Manifest contains an invalid artifact entry.')
  if (isAbsolute(entry.path) || entry.path.includes('..')) throw new Error(`Manifest contains an unsafe artifact path: ${entry.path}`)
  const artifactPath = resolve(projectRoot, entry.path)
  const child = relative(manifestDirectory, artifactPath)
  if (child.startsWith(`..${sep}`) || child === '..') throw new Error(`Artifact escapes the release directory: ${entry.path}`)
  if (seen.has(artifactPath)) throw new Error(`Manifest contains a duplicate artifact: ${entry.path}`)
  seen.add(artifactPath)
  const info = await stat(artifactPath)
  const bytes = await readFile(artifactPath)
  const hash = createHash('sha256').update(bytes).digest('hex').toUpperCase()
  if (!info.isFile() || info.size !== entry.bytes || hash !== entry.sha256) throw new Error(`Artifact integrity verification failed: ${entry.path}`)
}

for (const required of ['THIRD_PARTY_NOTICES.md', 'tape.cdx.json']) {
  if (![...seen].some((path) => basename(path) === required)) throw new Error(`Required release document is absent: ${required}`)
}

if (requireSignatures && process.platform === 'win32') {
  const installers = [...seen].filter((path) => /\.exe$/i.test(path) && !path.includes(`${sep}win-unpacked${sep}`))
  if (!installers.length) throw new Error('No Windows installer is available for Authenticode verification.')
  for (const path of installers) execFileSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', resolve('scripts/verify-authenticode.ps1'), '-Path', path], { stdio: 'inherit' })
}

if (requireSignatures && process.platform === 'darwin') {
  const diskImages = [...seen].filter((path) => /\.dmg$/i.test(path))
  if (!diskImages.length) throw new Error('No macOS disk image is available for signature/notarization verification.')
  for (const path of diskImages) {
    execFileSync('codesign', ['--verify', '--deep', '--strict', '--verbose=2', path], { stdio: 'inherit' })
    execFileSync('xcrun', ['stapler', 'validate', path], { stdio: 'inherit' })
  }
}

console.log(`Verified ${seen.size} immutable Tape release artifacts${requireSignatures ? ' and required platform signatures' : ''}.`)
