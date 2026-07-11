import { _electron as electron } from 'playwright'
import axe from 'axe-core'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const projectRoot = resolve('.')
const libraryRoot = resolve('.test-library')
const profileRoot = resolve('output', 'playwright', 'accessibility-profile')
const screenshotRoot = resolve('.agent_specs', 'tape_5_test_screenshots')
await rm(profileRoot, { recursive: true, force: true })
await mkdir(profileRoot, { recursive: true })
await mkdir(screenshotRoot, { recursive: true })

const assert = (condition, message) => { if (!condition) throw new Error(message) }
const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const electronApp = await electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: projectRoot }),
  env: { ...process.env, TAPE_USER_DATA_DIR: profileRoot, TAPE_TEST_DIALOG_ROOT: libraryRoot }
})
const page = await electronApp.firstWindow()
const errors = []
const accessibilityAudits = []
page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
page.on('pageerror', (error) => errors.push(error.message))

const activate = async (locator) => {
  await locator.focus()
  assert(await locator.evaluate((element) => element === document.activeElement), `Keyboard target did not receive focus: ${await locator.getAttribute('aria-label') ?? await locator.innerText()}`)
  await page.keyboard.press('Enter')
}
const auditAccessibility = async (surface) => {
  await page.evaluate(axe.source)
  const result = await page.evaluate(async () => window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }))
  accessibilityAudits.push({ surface, violations: result.violations })
}

try {
  await page.getByRole('dialog', { name: 'Your music becomes a shelf of tapes.' }).waitFor()
  await activate(page.getByRole('button', { name: 'Add your first music folder' }))
  await page.waitForSelector('.album-spine', { timeout: 15_000 })
  await activate(page.getByRole('button', { name: 'Begin physical walkthrough' }))
  await page.getByText('Choose a tape from the shelf.').waitFor()

  await activate(page.locator('[data-view="settings"]'))
  const reducedMotion = page.getByLabel('Reduced motion')
  await reducedMotion.focus(); await page.keyboard.press('Space')
  const mechanicalSounds = page.getByLabel('Mechanical sounds')
  await mechanicalSounds.focus(); await page.keyboard.press('Space')
  for (const label of ['High contrast', 'Large UI', 'Low graphics']) {
    const control = page.getByLabel(label)
    await control.focus(); await page.keyboard.press('Space')
    assert(await control.isChecked(), `${label} should be enabled through the keyboard.`)
  }
  assert(await reducedMotion.isChecked(), 'Reduced motion should be enabled through the keyboard.')
  assert(!(await mechanicalSounds.isChecked()), 'Mechanical sounds should be disabled for silent automated testing.')
  await activate(page.locator('[data-view="collection"]'))

  await activate(page.locator('.album-spine').first())
  await page.getByText('Open the clear case.').waitFor()
  await activate(page.getByRole('button', { name: 'Open case' }))
  await page.getByText('Lift out the cassette.').waitFor()
  await activate(page.getByRole('button', { name: 'Take out tape' }))
  await page.getByText('Carry it to the player.').waitFor()
  await activate(page.getByRole('button', { name: 'Carry to player' }))
  await page.getByText('Open the deck door.').waitFor()
  await activate(page.getByRole('button', { name: 'Open deck door' }))
  await page.getByText('Place the cassette.').waitFor()
  await activate(page.getByRole('button', { name: 'Place cassette' }))
  await page.getByText('Close the deck door.').waitFor()
  await activate(page.getByRole('button', { name: 'Close deck door' }))
  await page.getByText('Press Play.').waitFor()
  await page.getByLabel('Playback volume').fill('0')
  await activate(page.getByRole('button', { name: 'PLAY', exact: true }))
  await page.getByText('Your first tape is playing.').waitFor()
  await page.waitForFunction(() => document.querySelector('[data-accessibility-status]')?.textContent?.includes('playing'))
  const sideEndStatus = page.locator('[data-side-end-status]')
  assert(await sideEndStatus.getAttribute('role') === 'status', 'Side-end announcements should be exposed as an accessibility status region.')
  assert(await sideEndStatus.getAttribute('aria-live') === 'polite', 'Side-end announcements should use a polite live region.')
  assert(await sideEndStatus.getAttribute('aria-atomic') === 'true', 'Side-end announcements should be read atomically.')
  await auditAccessibility('keyboard reduced-motion player')
  await page.screenshot({ path: resolve(screenshotRoot, '01-keyboard-reduced-motion-complete.png'), fullPage: true })
  await activate(page.getByRole('button', { name: 'Finish guide' }))
  assert(await page.locator('.onboarding-coach').count() === 0, 'Finishing should dismiss the walkthrough.')

  await page.reload()
  await page.waitForSelector('.album-spine')
  assert(await page.getByRole('dialog').count() === 0, 'Completed onboarding should stay dismissed after restart.')
  await activate(page.locator('[data-view="settings"]'))
  assert(await page.getByLabel('Reduced motion').isChecked(), 'Reduced-motion preference should survive restart.')
  assert(await page.getByLabel('High contrast').isChecked(), 'High-contrast preference should survive restart.')
  assert(await page.getByLabel('Large UI').isChecked(), 'Large-UI preference should survive restart.')
  assert(await page.getByLabel('Low graphics').isChecked(), 'Low-graphics preference should survive restart.')
  assert(await page.locator('html').getAttribute('data-high-contrast') === 'true', 'Persisted high contrast should apply before continuing.')
  const outputSelect = page.getByLabel('Audio output device')
  await outputSelect.evaluate((select) => {
    const option = document.createElement('option')
    option.value = 'disconnected-accessibility-test-output'
    option.textContent = 'Disconnected accessibility test output'
    select.append(option)
  })
  await outputSelect.selectOption('disconnected-accessibility-test-output')
  const outputError = page.locator('.settings-error')
  await outputError.waitFor()
  const outputErrorText = (await outputError.textContent())?.trim() ?? ''
  assert(outputErrorText.length > 0, 'An unavailable output should expose a visible error message.')
  assert(await outputError.getAttribute('role') === 'status', 'An unavailable output should be exposed as an accessibility status region.')
  await page.waitForFunction((message) => document.querySelector('[data-accessibility-status]')?.textContent?.includes(message), outputErrorText)
  await outputSelect.selectOption('default')
  await outputError.waitFor({ state: 'detached' })
  await page.getByLabel('Interface language').selectOption('es')
  await page.waitForFunction(() => document.querySelector('[data-view="collection"]')?.textContent?.trim() === 'Colección' && document.documentElement.lang === 'es')
  assert((await page.locator('[data-view="collection"]').textContent())?.trim() === 'Colección', 'The externalized shell catalog should switch languages without restart.')
  assert(await page.locator('html').getAttribute('lang') === 'es', 'The document language should follow the selected locale.')
  await activate(page.locator('[data-view="collection"]'))
  await page.getByRole('heading', { name: 'Tus cintas' }).waitFor()
  await activate(page.locator('[data-view="settings"]'))
  await activate(page.getByRole('button', { name: 'Repetir guía inicial' }))
  await page.getByRole('dialog', { name: 'Tu música se convierte en una estantería de cintas.' }).waitFor()
  await activate(page.getByRole('button', { name: 'Omitir la guía inicial' }))
  await page.getByLabel('Idioma de la interfaz').selectOption('en')
  await page.waitForFunction(() => document.querySelector('[data-view="collection"]')?.textContent?.trim() === 'Collection' && document.documentElement.lang === 'en')
  await auditAccessibility('high-contrast large settings')
  await electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed())
    window?.setSize(980, 680)
    window?.webContents.setZoomFactor(2)
  })
  await page.waitForFunction(() => window.innerWidth <= 500 && window.devicePixelRatio >= 2)
  await auditAccessibility('minimum window at 200 percent zoom')
  const layoutBounds = await page.evaluate(() => ({ clientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth }))
  assert(layoutBounds.scrollWidth <= layoutBounds.clientWidth + 1, `The 200% minimum-window layout should not require page-level horizontal scrolling; received ${JSON.stringify(layoutBounds)}.`)
  const cdp = await page.context().newCDPSession(page)
  const accessibilityTree = await cdp.send('Accessibility.getFullAXTree')
  assert(accessibilityTree.nodes.some((node) => node.role?.value === 'status'), 'The platform accessibility tree should expose live status output.')
  assert(accessibilityTree.nodes.some((node) => node.name?.value === 'Settings'), 'The platform accessibility tree should expose the active priority surface by name.')
  await electronApp.evaluate(({ BrowserWindow }) => {
    const window = BrowserWindow.getAllWindows().find((candidate) => !candidate.isDestroyed())
    window?.webContents.setZoomFactor(1)
    window?.setSize(1440, 920)
  })
  await page.waitForFunction(() => window.innerWidth > 1000 && window.devicePixelRatio < 2)
  await activate(page.getByRole('button', { name: 'Replay first-run guide' }))
  await page.getByRole('dialog', { name: 'Your music becomes a shelf of tapes.' }).waitFor()
  await activate(page.getByRole('button', { name: 'Skip first-run guide' }))

  await writeFile(resolve(screenshotRoot, 'axe-wcag-aa.json'), `${JSON.stringify(accessibilityAudits, null, 2)}\n`)
  const violations = accessibilityAudits.flatMap((audit) => audit.violations.map((violation) => `${audit.surface}: ${violation.id} (${violation.nodes.length})`))
  assert(violations.length === 0, `WCAG AA automated violations were reported:\n${violations.join('\n')}`)
  assert(errors.length === 0, `Renderer errors were reported:\n${errors.join('\n')}`)
  console.log(`Accessibility/onboarding field test passed. Evidence: ${screenshotRoot}`)
} finally {
  await electronApp.close()
}
