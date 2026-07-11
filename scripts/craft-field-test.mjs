import { _electron as electron } from 'playwright'
import { createHash } from 'node:crypto'
import { mkdir, readdir, readFile, rm, stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const projectRoot = resolve('.')
const libraryRoot = resolve('.test-library')
const profileRoot = resolve('output', 'playwright', 'craft-profile')
const screenshotRoot = resolve('.agent_specs', 'tape_7_test_screenshots')
await rm(profileRoot, { recursive: true, force: true })
await mkdir(profileRoot, { recursive: true })
await mkdir(screenshotRoot, { recursive: true })

const assert = (condition, message) => { if (!condition) throw new Error(message) }
async function sourceState(root) {
  const entries = []
  async function walk(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name)
      if (entry.isDirectory()) await walk(path)
      else if (entry.isFile()) {
        const info = await stat(path)
        const digest = createHash('sha256').update(await readFile(path)).digest('hex')
        entries.push([path.slice(root.length), info.size, info.mtimeMs, digest])
      }
    }
  }
  await walk(root)
  return entries.sort(([left], [right]) => left.localeCompare(right))
}

const before = await sourceState(libraryRoot)
const packagedExecutable = process.env.TAPE_FIELD_EXECUTABLE
const launch = () => electron.launch({
  ...(packagedExecutable ? { executablePath: resolve(packagedExecutable), args: [] } : { args: ['.'], cwd: projectRoot }),
  env: { ...process.env, TAPE_USER_DATA_DIR: profileRoot, TAPE_TEST_DIALOG_ROOT: libraryRoot }
})
const errors = []
let app = await launch()
let page = await app.firstWindow()
const watch = () => {
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()) })
  page.on('pageerror', (error) => errors.push(error.message))
}
watch()

try {
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.getByRole('button', { name: 'Add music folder' }).click()
  await page.locator('.album-spine').first().waitFor({ timeout: 15_000 })
  await page.locator('.album-spine').first().click()
  const selectedTitle = await page.locator('.inspector-copy h1').innerText()
  await page.getByText('Customize this tape', { exact: true }).click()
  await page.getByText('MARKER, PAPER & STICKERS', { exact: true }).click()

  const scene = page.locator('.case-canvas canvas')
  await scene.waitFor()
  const bounds = await scene.boundingBox()
  assert(bounds, '3D case canvas should be visible.')
  await page.getByRole('button', { name: /plain/i }).dragTo(scene, { targetPosition: { x: bounds.width * .68, y: bounds.height * .48 } })
  await page.waitForFunction(() => document.querySelector('.case-canvas')?.getAttribute('data-craft-physical-count') === '1')

  await page.getByRole('button', { name: 'MARKER', exact: true }).click()
  await page.mouse.move(bounds.x + bounds.width * .62, bounds.y + bounds.height * .44)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * .74, bounds.y + bounds.height * .56, { steps: 18 })
  await page.mouse.up()
  await page.waitForFunction(() => document.querySelector('.case-canvas')?.getAttribute('data-craft-stroke-count') === '1')

  await page.locator('.case-sticker-collection input[type="file"]').setInputFiles(resolve(libraryRoot, 'Calibration Signals', 'cover.png'))
  await page.waitForTimeout(300)
  assert(await page.locator('.case-sticker-collection article').count() === 1, 'Imported sticker art should be retained in the separately managed reusable collection.')
  await page.locator('.case-sticker-collection article > button').first().dragTo(scene, { targetPosition: { x: bounds.width * .72, y: bounds.height * .48 } })
  await page.waitForFunction(() => document.querySelector('.case-canvas')?.getAttribute('data-craft-physical-count') === '2')

  await page.getByRole('button', { name: 'MOVE', exact: true }).click()
  await page.mouse.move(bounds.x + bounds.width * .72, bounds.y + bounds.height * .48)
  await page.mouse.down()
  await page.mouse.move(bounds.x + bounds.width * .76, bounds.y + bounds.height * .55, { steps: 8 })
  await page.mouse.up()
  await page.screenshot({ path: resolve(screenshotRoot, '01-album-craft-bench.png'), fullPage: true })

  await page.getByRole('button', { name: /SAVE CRAFT/i }).click()
  let saved
  for (let attempt = 0; attempt < 25 && !saved; attempt += 1) {
    saved = await page.evaluate(async (title) => (await window.tapeDesktop.getLibrary()).albums.find((album) => album.title === title)?.appearance?.craft, selectedTitle)
    if (!saved) await page.waitForTimeout(100)
  }
  if (!saved) {
    const message = await page.locator('[role="alert"],.library-error').allInnerTexts()
    throw new Error(`Craft did not persist for ${selectedTitle}. UI errors: ${message.join(' | ') || 'none'}`)
  }
  assert(saved?.version === 2, 'Album craft should save as an editable version-two document.')
  assert(saved.layers.some((layer) => layer.kind === 'paper') && saved.layers.some((layer) => layer.kind === 'stroke') && saved.layers.some((layer) => layer.kind === 'sticker'), 'Saved album craft should retain paper, marker, and sticker layers.')
  await page.screenshot({ path: resolve(screenshotRoot, '02-crafted-3d-case.png'), fullPage: true })

  await app.close()
  app = await launch()
  page = await app.firstWindow()
  watch()
  const reopened = await page.evaluate(async (title) => (await window.tapeDesktop.getLibrary()).albums.find((album) => album.title === title)?.appearance?.craft, selectedTitle)
  assert(reopened?.layers.length === 3, 'Craft layers should survive a complete application restart.')
  await page.locator('.album-spine').first().waitFor({ timeout: 15_000 })
  assert(await page.locator('.spine-craft').count() >= 1, 'Saved craft should render on the physical library spine.')
  await page.screenshot({ path: resolve(screenshotRoot, '03-crafted-library-spine.png'), fullPage: true })

  const after = await sourceState(libraryRoot)
  assert(JSON.stringify(after) === JSON.stringify(before), 'Craft customization must not alter source library bytes, size, or timestamps.')
  assert(errors.length === 0, `Renderer errors were reported:\n${errors.join('\n')}`)
  console.log(`Album craft field test passed. Evidence: ${screenshotRoot}`)
} finally {
  await app.close().catch(() => undefined)
}
