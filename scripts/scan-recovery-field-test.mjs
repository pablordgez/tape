import { _electron as electron } from 'playwright'
import { spawnSync } from 'node:child_process'
import { mkdir, rm, stat, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve('.test-scan-recovery')
const profile = resolve('output', 'playwright', 'scan-recovery-profile')
await rm(root, { recursive: true, force: true })
await rm(profile, { recursive: true, force: true })
await mkdir(profile, { recursive: true })

function silentWav() {
  const sampleRate = 8_000
  const samples = Buffer.alloc(800, 128)
  const buffer = Buffer.alloc(44 + samples.length)
  buffer.write('RIFF', 0); buffer.writeUInt32LE(36 + samples.length, 4); buffer.write('WAVE', 8)
  buffer.write('fmt ', 12); buffer.writeUInt32LE(16, 16); buffer.writeUInt16LE(1, 20); buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24); buffer.writeUInt32LE(sampleRate, 28); buffer.writeUInt16LE(1, 32); buffer.writeUInt16LE(8, 34)
  buffer.write('data', 36); buffer.writeUInt32LE(samples.length, 40); samples.copy(buffer, 44)
  return buffer
}

async function addAlbum(index) {
  const directory = resolve(root, `Recovery Album ${String(index).padStart(3, '0')}`)
  await mkdir(directory, { recursive: true })
  await writeFile(resolve(directory, '01 Silent.wav'), silentWav())
}

const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const launch = (extraEnv = {}) => electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: resolve('.') }),
  env: { ...process.env, ...extraEnv, TAPE_USER_DATA_DIR: profile, TAPE_TEST_DIALOG_ROOT: root }
})
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await addAlbum(0)
const baselineSource = resolve(root, 'Recovery Album 000', '01 Silent.wav')
const baselineStat = await stat(baselineSource)

let app = await launch()
let page = await app.firstWindow()
await page.getByRole('button', { name: 'Skip first-run guide' }).click()
await page.getByRole('button', { name: 'Add music folder' }).click()
await page.getByText('1 albums · 1 tracks').waitFor({ timeout: 15_000 })
await app.close()

for (let index = 1; index <= 240; index += 1) await addAlbum(index)

app = await launch({ TAPE_TEST_SCAN_DELAY_MS: '18' })
page = await app.firstWindow()
await page.waitForFunction(() => {
  const text = document.querySelector('.collection-count')?.textContent ?? ''
  const match = text.match(/Reading metadata\s*·\s*(\d+)/i)
  return match && Number(match[1]) >= 4
}, undefined, { timeout: 15_000 })
const interruptedPid = app.process().pid
assert(interruptedPid, 'The scan recovery test requires the Electron process id.')
const interruptedClosed = app.waitForEvent('close')
if (process.platform === 'win32') {
  const killed = spawnSync('taskkill', ['/PID', String(interruptedPid), '/T', '/F'], { stdio: 'ignore' })
  assert(killed.status === 0, 'The scan recovery test could not force-terminate the Electron process tree.')
} else {
  app.process().kill('SIGKILL')
}
await interruptedClosed

app = await launch()
page = await app.firstWindow()
await page.getByText('241 albums · 241 tracks').waitFor({ timeout: 30_000 })
const after = await stat(baselineSource)
assert(after.size === baselineStat.size && after.mtimeMs === baselineStat.mtimeMs, 'Interrupted and recovered scans must not modify source files.')
const diagnostics = await page.evaluate(() => window.tapeDesktop.getLibrary())
assert(diagnostics.scanning === false && !diagnostics.scanProgress, 'The recovered catalog should finish outside an orphaned scan state.')
assert(diagnostics.issues.length === 0, `The recovered scan reported issues: ${JSON.stringify(diagnostics.issues.slice(0, 3))}`)
await app.close()
console.log('Forced-shutdown scan recovery field test passed.')
