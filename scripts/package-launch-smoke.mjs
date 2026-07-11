import { _electron as electron } from 'playwright'
import { mkdir, rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const candidates = process.platform === 'win32'
  ? ['release/win-unpacked/Tape.exe']
  : process.platform === 'linux'
    ? ['release/linux-unpacked/tape', 'release/linux-unpacked/Tape']
    : [
        `release/mac-${process.arch}/Tape.app/Contents/MacOS/Tape`,
        'release/mac/Tape.app/Contents/MacOS/Tape',
        'release/mac-arm64/Tape.app/Contents/MacOS/Tape',
        'release/mac-x64/Tape.app/Contents/MacOS/Tape'
      ]

let executablePath = process.env.TAPE_FIELD_EXECUTABLE ? resolve(process.env.TAPE_FIELD_EXECUTABLE) : undefined
if (executablePath) {
  try { await stat(executablePath) } catch { throw new Error(`TAPE_FIELD_EXECUTABLE does not exist: ${executablePath}`) }
} else {
  for (const candidate of candidates) {
    try { await stat(resolve(candidate)); executablePath = resolve(candidate); break } catch { /* Try the next host-architecture layout. */ }
  }
}
if (!executablePath) throw new Error(`No unpacked Tape executable was found for ${process.platform}/${process.arch}: ${candidates.join(', ')}`)

const profileRoot = resolve('output', 'package-smoke', `${process.platform}-${process.arch}`)
await rm(profileRoot, { recursive: true, force: true })
await mkdir(profileRoot, { recursive: true })
const rendererErrors = []
const application = await electron.launch({
  executablePath,
  args: process.env.TAPE_SMOKE_DISABLE_GPU === '1' ? ['--disable-gpu'] : [],
  env: { ...process.env, TAPE_USER_DATA_DIR: profileRoot, TAPE_TEST_DIALOG_ROOT: resolve('.test-library') }
})

try {
  const page = await application.firstWindow({ timeout: 20_000 })
  page.setDefaultTimeout(20_000)
  page.on('console', (message) => { if (message.type() === 'error') rendererErrors.push(message.text()) })
  page.on('pageerror', (error) => rendererErrors.push(error.message))
  await page.waitForLoadState('domcontentloaded')
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.getByRole('button', { name: 'Add music folder' }).click()
  await page.waitForSelector('.album-spine', { timeout: 20_000 })
  if (await page.locator('.album-spine').count() !== 1) throw new Error('The packaged folder picker should populate one deterministic tape.')
  await page.locator('[data-view="player"]').click()
  await page.getByText('Choose a tape first.').waitFor()
  await page.locator('[data-view="collection"]').click()
  await page.getByText('Your tapes').waitFor()
  await page.locator('[data-view="settings"]').click()
  await page.getByRole('heading', { name: 'Settings' }).waitFor()
  if (rendererErrors.length) throw new Error(`Packaged renderer errors:\n${rendererErrors.join('\n')}`)
  console.log(`Packaged launch/navigation/folder smoke passed for ${process.platform}/${process.arch}.`)
} finally {
  await application.close()
}
