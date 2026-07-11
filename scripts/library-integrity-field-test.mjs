import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, readFile, rename, rm, stat } from 'node:fs/promises'
import { dirname, resolve, sep } from 'node:path'

const projectRoot = resolve('.')
const fixtureSource = resolve('.test-library', 'Calibration Signals', '01 Ultrasonic Stereo A.wav')
const libraryRoot = resolve('.test-library-integrity')
const albumRoot = resolve(libraryRoot, 'Moved Album')
const originalPath = resolve(albumRoot, '01 Original.wav')
const renamedPath = resolve(albumRoot, '01 Renamed.wav')
const repairPath = resolve('.test-library-repair', '01 Repaired.wav')
const profileRoot = resolve('output', 'playwright', 'integrity-profile')
const screenshotRoot = resolve('.agent_specs', 'tape_4_test_screenshots')

for (const target of [libraryRoot, dirname(repairPath), profileRoot]) {
  if (!target.startsWith(`${projectRoot}${sep}`)) throw new Error(`Refusing to clean path outside workspace: ${target}`)
  await rm(target, { recursive: true, force: true })
}
await mkdir(albumRoot, { recursive: true })
await mkdir(dirname(repairPath), { recursive: true })
await mkdir(profileRoot, { recursive: true })
await mkdir(screenshotRoot, { recursive: true })
await copyFile(fixtureSource, originalPath)

const digest = async (filePath) => createHash('sha256').update(await readFile(filePath)).digest('hex')
const originalHash = await digest(originalPath)
const originalMtime = (await stat(originalPath)).mtimeMs
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const electronApp = await electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: projectRoot }),
  env: {
    ...process.env,
    TAPE_USER_DATA_DIR: profileRoot,
    TAPE_TEST_LIBRARY: libraryRoot,
    TAPE_TEST_REPAIR_PATH: repairPath
  }
})
const page = await electronApp.firstWindow()
const errors = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', (error) => errors.push(error.message))

try {
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.waitForSelector('.album-spine', { timeout: 15_000 })
  const initial = await page.evaluate(() => window.tapeDesktop.getLibrary())
  const initialTrack = initial.albums[0]?.tracks[0]
  assert(initialTrack?.available === true, 'Fixture track should begin available.')
  const stableId = initialTrack.id

  await page.locator('[data-view="mixtape"]').click()
  await page.getByRole('button', { name: 'Create first tape' }).click()
  await page.getByLabel('RECORDING SOURCE').selectOption({ index: 1 })
  await page.getByRole('button', { name: /Add .* to Side A/ }).first().click()
  await page.waitForTimeout(150)
  await page.locator('[data-view="collection"]').click()

  await rename(originalPath, renamedPath)
  await page.waitForFunction(async ({ stableId }) => {
    const snapshot = await window.tapeDesktop.getLibrary()
    const track = snapshot.albums.flatMap((album) => album.tracks).find((candidate) => candidate.id === stableId)
    return track?.available === true && track.lastKnownPath?.endsWith('01 Renamed.wav')
  }, { stableId }, { timeout: 15_000 })
  assert(await digest(renamedPath) === originalHash, 'Moving within the library must not alter source bytes.')
  assert((await stat(renamedPath)).mtimeMs === originalMtime, 'Moving within the library must not alter source mtime.')

  await rename(renamedPath, repairPath)
  await page.waitForFunction(async ({ stableId }) => {
    const snapshot = await window.tapeDesktop.getLibrary()
    return snapshot.albums.flatMap((album) => album.tracks).some((track) => track.id === stableId && track.available === false)
  }, { stableId }, { timeout: 15_000 })
  await page.waitForSelector('.spine-missing')
  await page.screenshot({ path: resolve(screenshotRoot, '01-missing-tape-preserved.png'), fullPage: true })

  await page.locator('.album-spine').click()
  const missingStatus = page.locator('.missing-album-warning')
  await missingStatus.waitFor()
  assert(await missingStatus.getAttribute('role') === 'status', 'A missing-source album warning should be exposed as an accessibility status region.')
  assert((await missingStatus.textContent())?.includes('source'), 'The missing-source status should explain the unavailable source.')

  await page.locator('[data-view="mixtape"]').click()
  await page.getByText('MISSING SOURCE', { exact: true }).waitFor()
  await page.screenshot({ path: resolve(screenshotRoot, '02-missing-track-repair.png'), fullPage: true })
  await page.getByRole('button', { name: /Locate mixtape source 01 Original/i }).click()
  await page.waitForFunction(async ({ stableId }) => {
    const snapshot = await window.tapeDesktop.getLibrary()
    const track = snapshot.albums.flatMap((album) => album.tracks).find((candidate) => candidate.id === stableId)
    return track?.available === true && track.lastKnownPath?.endsWith('01 Repaired.wav')
  }, { stableId }, { timeout: 15_000 })
  await page.getByText('MISSING SOURCE', { exact: true }).waitFor({ state: 'detached' })
  await page.locator('[data-view="collection"]').click()
  await page.locator('.album-spine').click()
  await page.waitForSelector('.inspector-view')
  await page.getByRole('heading', { name: 'Moved Album' }).waitFor()
  await page.screenshot({ path: resolve(screenshotRoot, '03-repaired-same-tape.png'), fullPage: true })
  assert(await digest(repairPath) === originalHash, 'Repair must not alter source bytes.')
  assert((await stat(repairPath)).mtimeMs === originalMtime, 'Repair must not alter source mtime.')

  await page.reload()
  const reopened = await page.evaluate(() => window.tapeDesktop.getLibrary())
  const reopenedTrack = reopened.albums.flatMap((album) => album.tracks).find((track) => track.id === stableId)
  assert(reopenedTrack?.available === true, 'Repaired track should remain available after restart/reload.')
  assert(reopenedTrack?.lastKnownPath?.endsWith('01 Repaired.wav'), 'SQLite catalog should retain the repaired location.')
  await page.locator('[data-view="mixtape"]').click()
  assert(await page.getByText('MISSING SOURCE', { exact: true }).count() === 0, 'The persisted mixtape reference should resolve through the repaired stable track id after reload.')
  assert(errors.length === 0, `Renderer errors were reported:\n${errors.join('\n')}`)
  console.log(`Library integrity field test passed. Stable track id: ${stableId}. Evidence: ${screenshotRoot}`)
} finally {
  await electronApp.close()
}
