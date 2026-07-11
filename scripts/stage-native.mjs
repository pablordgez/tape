import { copyFile, mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'

const executable = process.platform === 'win32' ? 'tape-media-service.exe' : 'tape-media-service'
const source = resolve('target', 'release', executable)
const destinationDirectory = resolve('.artifacts', 'native')
await mkdir(destinationDirectory, { recursive: true })
await copyFile(source, resolve(destinationDirectory, executable))
console.log(`Staged native media service for ${process.platform}.`)
