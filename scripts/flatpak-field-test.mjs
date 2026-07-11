import { chromium } from 'playwright'
import { createHash } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { mkdir, readFile, readdir, rm, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { resolve } from 'node:path'

const appId = 'com.tape.player'
const debugPort = 9339
const libraryRoot = resolve('.test-library')
const profileRoot = resolve(homedir(), '.var', 'app', appId, 'data', 'tape-flatpak-smoke-profile')
const evidenceRoot = resolve('output', 'playwright', 'flatpak-smoke')
const screenshotPath = resolve(evidenceRoot, 'installed-flatpak-library.png')
const orcaEnabled = process.env.TAPE_ORCA_FIELD_TEST === '1'
const orcaDebugPath = resolve(evidenceRoot, 'orca-debug.log')
const orcaEvidencePath = resolve(evidenceRoot, 'orca-evidence.json')
const assert = (condition, message) => { if (!condition) throw new Error(message) }

const sourceManifest = async () => {
  const entries = []
  const visit = async (directory) => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = resolve(directory, entry.name)
      if (entry.isDirectory()) await visit(path)
      else if (entry.isFile()) entries.push([path, createHash('sha256').update(await readFile(path)).digest('hex')])
    }
  }
  await visit(libraryRoot)
  return entries.sort(([left], [right]) => left.localeCompare(right))
}

const waitForCdp = async () => {
  const deadline = Date.now() + 25_000
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`http://127.0.0.1:${debugPort}/json/version`)
      if (response.ok) return
    } catch {}
    await new Promise((done) => setTimeout(done, 250))
  }
  throw new Error('The installed Flatpak did not expose its Electron debugging endpoint.')
}

await rm(profileRoot, { recursive: true, force: true })
await mkdir(evidenceRoot, { recursive: true })
await unlink(orcaDebugPath).catch(() => undefined)
const before = await sourceManifest()
const logs = []
const orca = orcaEnabled
  ? spawn('orca', ['--replace', '--debug-file', orcaDebugPath], {
      env: { ...process.env, PULSE_SERVER: 'unix:/nonexistent' },
      stdio: ['ignore', 'ignore', 'ignore']
    })
  : undefined
if (orca) await new Promise((done) => setTimeout(done, 2_500))
const app = spawn('flatpak', [
  'run',
  '--user',
  '--share=network',
  '--nosocket=wayland',
  '--socket=x11',
  `--env=DISPLAY=${process.env.DISPLAY ?? ':99'}`,
  '--env=WAYLAND_DISPLAY=',
  '--env=ACCESSIBILITY_ENABLED=1',
  '--env=NO_AT_BRIDGE=0',
  `--env=TAPE_TEST_DIALOG_ROOT=${libraryRoot}`,
  '--env=TAPE_USER_DATA_DIR=/var/data/tape-flatpak-smoke-profile',
  appId,
  `--remote-debugging-port=${debugPort}`,
  ...(orcaEnabled ? ['--force-renderer-accessibility'] : []),
  ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []),
  '--disable-gpu'
], { env: { ...process.env, ELECTRON_ENABLE_LOGGING: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
app.stdout.on('data', (chunk) => logs.push(chunk.toString()))
app.stderr.on('data', (chunk) => logs.push(chunk.toString()))

let browser
try {
  await waitForCdp()
  browser = await chromium.connectOverCDP(`http://127.0.0.1:${debugPort}`)
  const context = browser.contexts()[0]
  assert(context, 'Electron did not expose a browser context.')
  const page = context.pages().find((candidate) => candidate.url().startsWith('file:')) ?? context.pages()[0]
  assert(page, 'Electron did not expose its renderer page.')
  page.setDefaultTimeout(20_000)
  if (orcaEnabled) {
    let focused = false
    for (let attempt = 0; attempt < 20 && !focused; attempt += 1) {
      focused = spawnSync('xdotool', ['search', '--onlyvisible', '--name', '.*', 'windowfocus'], { stdio: 'ignore' }).status === 0
      if (!focused) await new Promise((done) => setTimeout(done, 250))
    }
    assert(focused, 'The Orca field run could not give the isolated Tape window native X focus.')
    await new Promise((done) => setTimeout(done, 1_000))
  }
  const rendererErrors = []
  page.on('console', (message) => { if (message.type() === 'error') rendererErrors.push(message.text()) })
  page.on('pageerror', (error) => rendererErrors.push(error.message))

  await page.getByRole('dialog', { name: 'Your music becomes a shelf of tapes.' }).waitFor()
  assert(await page.locator('.album-spine').count() === 0, 'A fresh Flatpak profile should not contain placeholder tapes.')
  const skipGuide = page.getByRole('button', { name: 'Skip first-run guide' })
  await skipGuide.focus()
  if (orcaEnabled) await new Promise((done) => setTimeout(done, 700))
  await skipGuide.click()

  for (const [view, heading] of [['player', /Choose a tape first/], ['mixtape', /Make a tape/], ['settings', /Settings/], ['collection', /Your tapes/]]) {
    const navigation = page.locator(`[data-view="${view}"]`)
    await navigation.focus()
    if (orcaEnabled) await new Promise((done) => setTimeout(done, 700))
    await navigation.click()
    await page.getByRole('heading', { name: heading }).first().waitFor()
    if (orcaEnabled) await new Promise((done) => setTimeout(done, 700))
  }

  await page.locator('[data-view="settings"]').click()
  const mechanicalSounds = page.getByLabel('Mechanical sounds')
  if (await mechanicalSounds.isChecked()) await mechanicalSounds.uncheck()
  await page.locator('[data-view="collection"]').click()
  const addFolder = page.getByRole('button', { name: 'Add music folder' })
  await addFolder.focus()
  if (orcaEnabled) await new Promise((done) => setTimeout(done, 700))
  await addFolder.click()
  await page.waitForSelector('.album-spine', { timeout: 25_000 })
  assert((await page.locator('.album-spine').first().innerText()).includes('Calibration Signals'), 'The Flatpak should scan the selected deterministic album.')
  assert(await page.evaluate(() => typeof window.tapeDesktop?.getLibrary === 'function'), 'The Flatpak preload bridge should remain available inside the sandbox.')
  await page.screenshot({ path: screenshotPath, fullPage: true })
  if (orcaEnabled) await new Promise((done) => setTimeout(done, 2_000))
  assert(rendererErrors.length === 0, `Renderer errors were reported:\n${rendererErrors.join('\n')}`)
} catch (error) {
  throw new Error(`${error instanceof Error ? error.message : String(error)}\nFlatpak launch log:\n${logs.join('').slice(-8_000)}`)
} finally {
  if (browser) await browser.close().catch(() => undefined)
  spawnSync('flatpak', ['kill', appId], { stdio: 'ignore' })
  if (!app.killed) app.kill('SIGTERM')
  if (orca) {
    orca.kill('SIGTERM')
    spawnSync('pkill', ['-TERM', '-x', 'orca'], { stdio: 'ignore' })
  }
}

const after = await sourceManifest()
assert(JSON.stringify(after) === JSON.stringify(before), 'The installed Flatpak changed source-library bytes.')
if (orcaEnabled) {
  await new Promise((done) => setTimeout(done, 750))
  const debugLog = await readFile(orcaDebugPath, 'utf8')
  const speechEvents = debugLog.split(/\r?\n/).filter((line) => line.includes('SPEECH OUTPUT:'))
  const combinedSpeech = speechEvents.join('\n')
  for (const expected of ['Collection', 'Player', 'Mixtape Studio', 'Settings', 'Add music folder']) {
    assert(combinedSpeech.includes(expected), `Orca did not log the expected Tape announcement: ${expected}`)
  }
  await writeFile(orcaEvidencePath, `${JSON.stringify({
    capturedAt: new Date().toISOString(),
    screenReader: 'Orca 48.1 / AT-SPI2 2.56.2',
    audioOutput: 'disabled with an invalid private Pulse socket',
    application: 'installed com.tape.player Flatpak',
    announcements: speechEvents,
    sourceIntegrity: 'unchanged'
  }, null, 2)}\n`)
  await unlink(orcaDebugPath)
}
console.log(`Installed Flatpak field test passed. Screenshot: ${screenshotPath}`)
