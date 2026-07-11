import { decode, encode } from '@msgpack/msgpack'
import { createHash, randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { mkdir, readFile, rm, stat } from 'node:fs/promises'
import { resolve } from 'node:path'

const executable = process.env.TAPE_NATIVE_EXECUTABLE
  ? resolve(process.env.TAPE_NATIVE_EXECUTABLE)
  : resolve('target', 'debug', process.platform === 'win32' ? 'tape-media-service.exe' : 'tape-media-service')
const root = resolve('.test-codec-library', 'Silent Codec Corpus')
const outputRoot = resolve('.artifacts', 'codec-smoke')
await rm(outputRoot, { recursive: true, force: true })
await mkdir(outputRoot, { recursive: true })

const fixtures = [
  ['mp3', '01 MP3.mp3', 48_000],
  ['aac-m4a', '02 AAC M4A.m4a', 48_000],
  ['vorbis', '03 Ogg Vorbis.ogg', 48_000],
  ['opus', '04 Opus.opus', 48_000],
  ['flac', '05 FLAC.flac', 48_000],
  ['alac', '06 ALAC.m4a', 48_000],
  ['wav', '07 WAV.wav', 48_000],
  ['aiff', '08 AIFF.aiff', 48_000],
  ['hires-wav', '09 Hi-Resolution WAV.wav', 96_000]
].map(([id, name, sampleRate]) => ({ id, name, sampleRate, sourcePath: resolve(root, name) }))

const child = spawn(executable, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
let stderr = ''
let incoming = Buffer.alloc(0)
const waiting = []
child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8') })
child.stdout.on('data', (chunk) => {
  incoming = Buffer.concat([incoming, chunk])
  while (incoming.length >= 4) {
    const length = incoming.readUInt32LE(0)
    if (incoming.length < length + 4) return
    const response = decode(incoming.subarray(4, length + 4))
    incoming = incoming.subarray(length + 4)
    waiting.shift()?.resolve(response)
  }
})

const request = (command) => new Promise((resolveRequest, reject) => {
  const requestId = randomUUID()
  const payload = Buffer.from(encode({ protocolVersion: 4, requestId, command }))
  const header = Buffer.alloc(4); header.writeUInt32LE(payload.length)
  const timeout = setTimeout(() => reject(new Error(`Native codec request timed out for ${command.type}.\n${stderr}`)), 15_000)
  waiting.push({ resolve: (response) => {
    clearTimeout(timeout)
    if (response.result?.type === 'error') reject(new Error(`${response.result.code}: ${response.result.message}\n${stderr}`))
    else resolveRequest(response.result)
  } })
  child.stdin.write(Buffer.concat([header, payload]))
})
const sha = (buffer) => createHash('sha256').update(buffer).digest('hex')
const assert = (condition, message) => { if (!condition) throw new Error(`${message}\n${stderr}`) }
const sleep = (milliseconds) => new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds))
const isMissingAudioDevice = (error) => /no system audio output|no output device|no device|failed to get the config for the given device|cannot find card|unknown pcm default/i.test(String(error))

try {
  for (const fixture of fixtures) {
    const beforeStat = await stat(fixture.sourcePath)
    const beforeHash = sha(await readFile(fixture.sourcePath))
    const destinationPath = resolve(outputRoot, `${fixture.id}.wav`)
    let result
    try {
      result = await request({ type: 'decodeToWav', sourcePath: fixture.sourcePath, destinationPath })
    } catch (error) {
      throw new Error(`${fixture.name}: ${String(error)}`)
    }
    assert(result.type === 'mediaDecoded', `${fixture.name} should decode through the native service.`)
    assert(result.summary.sampleRate === fixture.sampleRate && result.summary.channels === 2 && result.summary.pcmFormat === 'f32le', `${fixture.name} should retain ${fixture.sampleRate} Hz stereo PCM; received ${JSON.stringify(result.summary)}.`)
    assert((await stat(destinationPath)).size > 44, `${fixture.name} should produce decoded PCM.`)
    const afterStat = await stat(fixture.sourcePath)
    assert(afterStat.size === beforeStat.size && afterStat.mtimeMs === beforeStat.mtimeMs && sha(await readFile(fixture.sourcePath)) === beforeHash, `${fixture.name} was modified by decode.`)
  }

  try {
    await request({ type: 'setTransportGain', volume: 0, balance: 0 })
    await request({ type: 'configureTransport', startIndex: 0, tracks: fixtures.map((fixture) => ({ id: fixture.id, sourcePath: fixture.sourcePath, durationMs: 1_200 })) })
    for (const [index, fixture] of fixtures.entries()) {
      await request({ type: 'selectTransportTrack', index })
      await request({ type: 'playTransport' })
      await sleep(120)
      const state = await request({ type: 'getTransportStatus' })
      assert(state.status.phase === 'playing' && state.status.currentTrackId === fixture.id && state.status.positionMs > 20, `${fixture.name} should stream through native output.`)
      await request({ type: 'pauseTransport' })
    }
  } catch (error) {
    if (process.env.TAPE_REQUIRE_AUDIO_DEVICE === '1' || !isMissingAudioDevice(error)) throw error
    console.warn(`Native codec hardware stream checks skipped: ${String(error).split('\n')[0]}`)
  }
  console.log(`Native codec smoke passed for ${fixtures.length} silent formats.`)
} finally {
  child.kill()
}
