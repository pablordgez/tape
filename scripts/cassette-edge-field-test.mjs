import { _electron as electron } from 'playwright'
import { mkdir, rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve('.test-cassette-edges')
const profile = resolve('output', 'playwright', 'cassette-edge-profile')
const longSource = resolve(root, 'Unspoolable Recording', '01 Silent Sixty One Minute Piece.wav')
await rm(profile, { recursive: true, force: true })
await mkdir(profile, { recursive: true })
const before = await stat(longSource)

const assert = (condition, message) => {
  if (!condition) throw new Error(message)
}

const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const app = await electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: resolve('.') }),
  env: { ...process.env, TAPE_USER_DATA_DIR: profile, TAPE_TEST_DIALOG_ROOT: root }
})
const page = await app.firstWindow()
const errors = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', (error) => errors.push(error.message))

try {
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.getByRole('button', { name: 'Add music folder' }).click()
  await page.waitForSelector('.album-spine', { timeout: 20_000 })
  assert(await page.locator('.album-spine').count() === 2, 'The edge fixture should import as two albums.')

  await page.locator('[data-view="settings"]').click()
  await page.getByLabel('Mechanical sounds').uncheck()
  await page.locator('[data-view="collection"]').click()

  const multiSpine = page.locator('.album-spine').filter({ hasText: 'Long Box Set' })
  await multiSpine.waitFor()
  assert((await multiSpine.innerText()).includes('×2'), 'A 150-minute album should be labeled as a two-cassette set on the shelf.')
  await multiSpine.click()
  const volumeTwo = page.getByRole('button', { name: /VOL\. 2/i })
  await volumeTwo.waitFor()
  await volumeTwo.click()
  assert(await volumeTwo.getAttribute('aria-pressed') === 'true', 'Volume 2 should be selectable in the case.')
  await page.getByText(/volume 2 of 2/i).waitFor()
  await page.getByText(/03 Silent Reel Three/i).waitFor()
  assert(await page.getByText(/01 Silent Reel One/i).count() === 0, 'Volume 2 must not show tracks from volume 1.')

  await page.getByRole('button', { name: 'Open case' }).click()
  await page.getByRole('button', { name: 'Take out tape' }).click()
  await page.getByRole('button', { name: 'Carry to player' }).click()
  await page.getByRole('button', { name: 'Open deck door' }).click()
  await page.getByRole('button', { name: 'Place cassette' }).click()
  await page.getByRole('button', { name: 'Close deck door' }).click()
  await page.getByText(/Long Box Set · VOL\. 2/i).waitFor()
  await page.getByLabel('Playback volume').fill('0')
  await page.getByRole('button', { name: 'PLAY', exact: true }).click()
  await page.waitForTimeout(700)
  const multiStatus = await page.evaluate(() => window.tapeDesktop.getTransportStatus())
  assert(multiStatus.phase === 'playing', 'The selected second cassette should own native playback.')
  const displayedTrack = await page.locator('.now-playing-strip strong').innerText()
  assert(displayedTrack.toLocaleLowerCase().includes('03 silent reel three'), `The deck should queue only volume 2 tracks; displayed “${displayedTrack}”.`)
  await page.getByRole('button', { name: 'STOP', exact: true }).click()
  await page.getByRole('button', { name: 'EJECT', exact: true }).click()
  await page.getByRole('button', { name: 'EJECT', exact: true }).click()

  await page.locator('[data-view="collection"]').click()
  await page.locator('.album-spine').filter({ hasText: 'Unspoolable Recording' }).click()
  await page.getByText(/cassette-incompatible recording/i).waitFor()
  await page.getByText(/longer than the 60-minute side limit/i).waitFor()
  assert(await page.getByRole('button', { name: 'Open case' }).count() === 0, 'An incompatible recording must not expose a fake physical cassette workflow.')
  await page.getByRole('button', { name: /Play 01 Silent Sixty One Minute Piece directly/i }).click()
  await page.waitForTimeout(700)
  const directStatus = await page.evaluate(() => window.tapeDesktop.getTransportStatus())
  assert(directStatus.phase === 'playing', 'A cassette-incompatible source should remain playable through accessible library controls.')
  assert(directStatus.durationMs > 60 * 60 * 1_000, 'Direct playback should preserve the real over-60-minute duration.')
  await page.getByRole('button', { name: 'Stop', exact: true }).click()

  const after = await stat(longSource)
  assert(after.size === before.size && after.mtimeMs === before.mtimeMs, 'Edge-case playback must not modify the source file.')
  assert(errors.length === 0, `Renderer errors were reported:\n${errors.join('\n')}`)
  console.log('Cassette edge-case field test passed.')
} finally {
  await app.close()
}
