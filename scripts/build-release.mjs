import { spawn } from 'node:child_process'

const rawUrl = process.env.TAPE_UPDATE_URL
if (!rawUrl) throw new Error('TAPE_UPDATE_URL is required for a signed update-channel build.')
const updateUrl = new URL(rawUrl)
if (updateUrl.protocol !== 'https:' || updateUrl.username || updateUrl.password || updateUrl.search || updateUrl.hash) {
  throw new Error('TAPE_UPDATE_URL must be a credential-free HTTPS base URL without a query or fragment.')
}

const executable = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm'
const run = (args) => new Promise((resolveRun, reject) => {
  const child = spawn(executable, args, { stdio: 'inherit', windowsHide: true })
  child.on('error', reject)
  child.on('exit', (code) => code === 0 ? resolveRun() : reject(new Error(`pnpm ${args.join(' ')} exited with ${code ?? 1}.`)))
})

for (const script of ['assets:icons', 'release:metadata', 'native:stage', 'build']) await run(['run', script])
await run([
  'exec', 'electron-builder', '--publish', 'never',
  '--config.publish.provider=generic',
  `--config.publish.url=${updateUrl.toString()}`
])
await run(['run', 'release:manifest'])
await run(['exec', 'node', 'scripts/verify-artifact-manifest.mjs', '--require-release-channel', '--require-signatures'])
