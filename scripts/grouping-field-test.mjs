import { _electron as electron } from 'playwright'
import { mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'

const root = resolve('.test-grouping-library')
const profile = resolve('output', 'playwright', 'grouping-profile')
await rm(profile, { recursive: true, force: true })
await mkdir(profile, { recursive: true })

const assert = (condition, message) => { if (!condition) throw new Error(message) }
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
  await page.getByRole('region', { name: 'Albums needing grouping review' }).waitFor({ timeout: 15_000 })
  assert(await page.locator('.album-spine').count() === 1, 'Ambiguous matching metadata should default to one non-destructive album group.')
  await page.getByText('Original Folder · Second Folder').waitFor()
  await page.getByRole('button', { name: 'Separate editions' }).click()
  await page.waitForFunction(() => document.querySelectorAll('.album-spine').length === 2, undefined, { timeout: 15_000 })
  assert(await page.getByRole('region', { name: 'Albums needing grouping review' }).count() === 0, 'A reviewed ambiguity should leave the unresolved queue.')
  const shelfText = await page.locator('.album-spine').allInnerTexts()
  assert(shelfText.some((text) => text.toLocaleLowerCase().includes('original folder')) && shelfText.some((text) => text.toLocaleLowerCase().includes('second folder')), `Separated editions should carry folder labels on their spines; received ${JSON.stringify(shelfText)}.`)

  await page.reload()
  await page.waitForSelector('.album-spine')
  assert(await page.locator('.album-spine').count() === 2, 'The grouping decision should survive restart from SQLite.')
  assert(await page.getByRole('region', { name: 'Albums needing grouping review' }).count() === 0, 'A persisted decision should not reappear as unresolved after restart.')
  assert(errors.length === 0, `Renderer errors were reported:\n${errors.join('\n')}`)
  console.log('Grouping review field test passed.')
} finally {
  await app.close()
}
