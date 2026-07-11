import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'

const minutes = Math.max(1, Number(process.env.TAPE_SOAK_MINUTES ?? 120))
const durationMs = minutes * 60_000
const restartSeconds = Math.max(10, Number(process.env.TAPE_SOAK_RESTART_SECONDS ?? 1_800))
const restartEveryIterations = Math.max(2, Math.round(restartSeconds / 5))
const libraryRoot = resolve('.test-codec-library')
const profileRoot = resolve('output', 'playwright', `soak-profile-${minutes}`)
const reportRoot = resolve('.artifacts', 'soak')
const reportPath = resolve(reportRoot, `soak-${minutes}m.json`)
await rm(profileRoot, { recursive: true, force: true })
await mkdir(profileRoot, { recursive: true })
await mkdir(reportRoot, { recursive: true })

const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const app = await electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: resolve('.') }),
  env: { ...process.env, TAPE_USER_DATA_DIR: profileRoot, TAPE_TEST_DIALOG_ROOT: libraryRoot, TAPE_TEST_NATIVE_RESTART: '1' }
})
const page = await app.firstWindow()
const rendererErrors = []
page.on('console', (message) => { if (message.type() === 'error') rendererErrors.push(message.text()) })
page.on('pageerror', (error) => rendererErrors.push(error.message))
const assert = (condition, message) => { if (!condition) throw new Error(message) }
const memorySamples = []
const startedAt = new Date().toISOString()
let scans = 0
let nativeRestarts = 0
let transitionPolls = 0
let transientTransitions = 0
let maximumTransitionPolls = 0
let lastClock = null
let recoveryDeadline = 0

async function sourceManifest(root) {
  const manifest = {}
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await visit(path)
      else if (entry.isFile()) {
        const metadata = await stat(path)
        const contents = await readFile(path)
        manifest[relative(root, path)] = {
          bytes: metadata.size,
          modifiedMs: metadata.mtimeMs,
          sha256: createHash('sha256').update(contents).digest('hex')
        }
      }
    }
  }
  await visit(root)
  return manifest
}

try {
  const initialSources = await sourceManifest(libraryRoot)
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.getByRole('button', { name: 'Add music folder' }).click()
  await page.waitForSelector('.album-spine', { timeout: 20_000 })
  await page.locator('[data-view="settings"]').click()
  await page.getByLabel('Mechanical sounds').uncheck()
  await page.locator('[data-view="collection"]').click()
  await page.locator('.album-spine').click()
  await page.getByRole('button', { name: 'Open case' }).click()
  await page.getByRole('button', { name: 'Take out tape' }).click()
  await page.getByRole('button', { name: 'Carry to player' }).click()
  await page.getByRole('button', { name: 'Open deck door' }).click()
  await page.getByRole('button', { name: 'Place cassette' }).click()
  await page.getByRole('button', { name: 'Close deck door' }).click()
  await page.getByLabel('Playback volume').fill('0')
  await page.getByRole('radio', { name: /repeat/i }).click()
  await page.getByRole('button', { name: 'PLAY', exact: true }).click()
  await page.getByRole('button', { name: 'Visualizers', exact: true }).click()
  await page.locator('[data-visualizer-mode="classic"]').click()
  await page.waitForSelector('[data-visualizer-canvas="classic"]')

  const initialMetrics = await app.evaluate(async ({ app: electronApp }) => electronApp.getAppMetrics())
  const initialPrivateKb = initialMetrics.reduce((total, metric) => total + metric.memory.privateBytes, 0)
  const deadline = Date.now() + durationMs
  let iteration = 0
  while (Date.now() < deadline) {
    await page.waitForTimeout(Math.min(5_000, Math.max(50, deadline - Date.now())))
    iteration += 1
    const status = await page.evaluate(() => window.tapeDesktop.getTransportStatus())
    if (status.phase === 'playing') recoveryDeadline = 0
    const withinRestartRecovery = recoveryDeadline > Date.now() && ['empty', 'ready', 'paused', 'stopped'].includes(status.phase)
    if (!withinRestartRecovery && ['ended', 'ready'].includes(status.phase)) {
      transitionPolls += 1
      transientTransitions += 1
      maximumTransitionPolls = Math.max(maximumTransitionPolls, transitionPolls)
    } else {
      transitionPolls = 0
    }
    assert(withinRestartRecovery || ['playing', 'ended', 'ready'].includes(status.phase), `Native transport left repeat playback in phase ${status.phase}.`)
    assert(transitionPolls < 3, `Auto-reverse repeat remained in phase ${status.phase} for at least ten seconds.`)
    if (!withinRestartRecovery && status.phase === 'playing' && lastClock?.trackId === status.currentTrackId) {
      assert(status.positionMs !== lastClock.positionMs, 'The native transport clock stalled during soak playback.')
    }
    if (!withinRestartRecovery) lastClock = { trackId: status.currentTrackId, positionMs: status.positionMs }

    const metrics = await app.evaluate(async ({ app: electronApp }) => electronApp.getAppMetrics())
    const privateKb = metrics.reduce((total, metric) => total + metric.memory.privateBytes, 0)
    memorySamples.push({ elapsedMs: durationMs - Math.max(0, deadline - Date.now()), privateKb, processCount: metrics.length })

    if (iteration % 6 === 0) {
      const snapshot = await page.evaluate(() => window.tapeDesktop.rescanLibrary())
      assert(snapshot.issues.length === 0 && snapshot.albums.length === 1, 'Repeated scans should preserve the silent codec album without issues.')
      scans += 1
    }
    if (iteration % restartEveryIterations === 0) {
      await page.evaluate(() => window.tapeDesktop.restartNativeTransportForTest())
      nativeRestarts += 1
      recoveryDeadline = Date.now() + 15_000
    }
    assert(rendererErrors.length === 0, `Renderer errors occurred during soak: ${rendererErrors.join('\n')}`)
  }

  const maximumPrivateKb = Math.max(initialPrivateKb, ...memorySamples.map((sample) => sample.privateKb))
  const growthKb = maximumPrivateKb - initialPrivateKb
  assert(growthKb < 768 * 1024, `Aggregate private memory grew by ${(growthKb / 1024).toFixed(1)} MB.`)
  const finalSources = await sourceManifest(libraryRoot)
  assert(JSON.stringify(finalSources) === JSON.stringify(initialSources), 'The soak changed one or more source audio files.')
  const sideEndAnnouncement = (await page.locator('[data-side-end-status]').textContent())?.trim() ?? ''
  assert(/Side [AB] ended\./.test(sideEndAnnouncement), 'A real side completion did not populate the screen-reader live region.')
  const report = { startedAt, finishedAt: new Date().toISOString(), requestedMinutes: minutes, restartSeconds, initialPrivateKb, maximumPrivateKb, growthKb, scans, nativeRestarts, transientTransitions, maximumTransitionPolls, sideEndAnnouncement, sourceIntegrity: 'sha256-size-mtime-unchanged', rendererErrors, memorySamples }
  await writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`)
  console.log(`${minutes}-minute audio/render/scan soak passed. Report: ${reportPath}`)
} finally {
  await app.close()
}
