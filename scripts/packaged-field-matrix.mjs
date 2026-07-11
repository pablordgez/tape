import { spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const candidates = process.platform === 'win32'
  ? ['release/win-unpacked/Tape.exe']
  : process.platform === 'linux'
    ? ['release/linux-unpacked/tape', 'release/linux-unpacked/Tape']
    : [`release/mac-${process.arch}/Tape.app/Contents/MacOS/Tape`, 'release/mac/Tape.app/Contents/MacOS/Tape']

let executable
for (const candidate of candidates) {
  try { await stat(resolve(candidate)); executable = resolve(candidate); break } catch { /* Try the next platform layout. */ }
}
if (!executable) throw new Error(`No packaged executable found for ${process.platform}/${process.arch}.`)

const run = (script, extraEnv = {}) => new Promise((resolveRun, reject) => {
  const child = spawn(process.execPath, [script], {
    stdio: 'inherit',
    windowsHide: true,
    env: { ...process.env, TAPE_FIELD_EXECUTABLE: executable, ...extraEnv }
  })
  child.once('error', reject)
  child.once('exit', (code) => code === 0 ? resolveRun() : reject(new Error(`${script} failed with exit code ${code}.`)))
})

for (const script of [
  'scripts/generate-test-library.mjs',
  'scripts/generate-cassette-edge-library.mjs',
  'scripts/generate-grouping-library.mjs',
  'scripts/package-launch-smoke.mjs',
  'scripts/field-test.mjs',
  'scripts/cassette-edge-field-test.mjs',
  'scripts/grouping-field-test.mjs',
  'scripts/scan-recovery-field-test.mjs',
  'scripts/mixtape-field-test.mjs',
  'scripts/library-integrity-field-test.mjs',
  'scripts/accessibility-field-test.mjs',
  'scripts/performance-field-test.mjs'
]) await run(script)

console.log(`Full packaged field matrix passed for ${process.platform}/${process.arch}: ${executable}`)
