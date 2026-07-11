import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const executableName = process.platform === 'win32' ? 'cargo.exe' : 'cargo'
const rustupCargo = join(homedir(), '.cargo', 'bin', executableName)
const cargo = process.env.CARGO || (existsSync(rustupCargo) ? rustupCargo : executableName)
const environment = { ...process.env }
const windowsCmakeBin = 'C:\\Program Files\\CMake\\bin'
if (process.platform === 'win32' && existsSync(join(windowsCmakeBin, 'cmake.exe')) && !(environment.Path ?? '').toLocaleLowerCase().includes(windowsCmakeBin.toLocaleLowerCase())) {
  environment.Path = `${windowsCmakeBin};${environment.Path ?? ''}`
}
const result = spawnSync(cargo, process.argv.slice(2), {
  cwd: process.cwd(),
  env: environment,
  stdio: 'inherit'
})

if (result.error) {
  console.error(`Unable to run Cargo at ${cargo}: ${result.error.message}`)
  process.exit(1)
}

process.exit(result.status ?? 1)
