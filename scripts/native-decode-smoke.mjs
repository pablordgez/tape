import { decode, encode } from '@msgpack/msgpack'
import { spawn } from 'node:child_process'
import { mkdir, rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const executable = resolve('target', 'debug', process.platform === 'win32' ? 'tape-media-service.exe' : 'tape-media-service')
const sourcePath = resolve('.test-library', 'Calibration Signals', '03 Hi-Resolution Ultrasonic 96k 24bit.wav')
const outputDirectory = resolve('.artifacts', 'native-smoke')
const destinationPath = resolve(outputDirectory, 'decoded.wav')
await mkdir(outputDirectory, { recursive: true })
await rm(destinationPath, { force: true })

const child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let stderr = ''
child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
const requestId = randomUUID()
const payload = Buffer.from(encode({
  protocolVersion: 4,
  requestId,
  command: { type: 'decodeToWav', sourcePath, destinationPath }
}))
const header = Buffer.alloc(4)
header.writeUInt32LE(payload.byteLength)
child.stdin.write(Buffer.concat([header, payload]))

const response = await new Promise((resolveResponse, reject) => {
  let incoming = Buffer.alloc(0)
  const timeout = setTimeout(() => reject(new Error('Native decoder timed out.')), 10_000)
  child.stdout.on('data', (chunk) => {
    incoming = Buffer.concat([incoming, chunk])
    if (incoming.length < 4) return
    const length = incoming.readUInt32LE(0)
    if (incoming.length < length + 4) return
    clearTimeout(timeout)
    resolveResponse(decode(incoming.subarray(4, 4 + length)))
  })
})
child.kill()
if (response.result?.type !== 'mediaDecoded') {
  throw new Error(`Native decode failed: ${JSON.stringify(response)}${stderr ? `\n${stderr}` : ''}`)
}
console.log(`Native decode smoke passed: ${response.result.summary.sampleRate} Hz / ${response.result.summary.channels} channels / ${response.result.summary.pcmFormat}`)
