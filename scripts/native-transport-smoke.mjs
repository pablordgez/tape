import { decode, encode } from '@msgpack/msgpack'
import { spawn } from 'node:child_process'
import { resolve } from 'node:path'
import { randomUUID } from 'node:crypto'

const executable = resolve('target', 'debug', process.platform === 'win32' ? 'tape-media-service.exe' : 'tape-media-service')
const album = resolve('.test-library', 'Calibration Signals')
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
  const header = Buffer.alloc(4)
  header.writeUInt32LE(payload.length)
  const timeout = setTimeout(() => reject(new Error(`Native transport timed out for ${command.type}.\n${stderr}`)), 10_000)
  waiting.push({ resolve: (response) => {
    clearTimeout(timeout)
    if (response.result?.type === 'error') reject(new Error(`${response.result.code}: ${response.result.message}\n${stderr}`))
    else resolveRequest(response.result)
  } })
  child.stdin.write(Buffer.concat([header, payload]))
})

const sleep = (milliseconds) => new Promise((resolveSleep) => setTimeout(resolveSleep, milliseconds))
const assert = (condition, message) => { if (!condition) throw new Error(`${message}\n${stderr}`) }
const isMissingAudioDevice = (error) => /no system audio output|no output device|no device|failed to get the config for the given device|cannot find card|unknown pcm default/i.test(String(error))

try {
  await request({ type: 'setTransportGain', volume: 0, balance: 0 })
  const configured = await request({
    type: 'configureTransport',
    startIndex: 0,
    tracks: [
      { id: 'first', sourcePath: resolve(album, '01 Ultrasonic Stereo A.wav'), durationMs: 8_000 },
      { id: 'second', sourcePath: resolve(album, '03 Hi-Resolution Ultrasonic 96k 24bit.wav'), durationMs: 2_000, dsp: { tapeType: 'typeIi', saturation: 0.35, hiss: 0, wowFlutter: 0.2, headCharacter: 0.25, stereoImperfection: 0.15 } }
    ]
  })
  assert(configured.type === 'transportConfigured', 'Native queue should configure.')
  await request({ type: 'playTransport' })
  await sleep(600)
  let state = await request({ type: 'getTransportStatus' })
  assert(state.status.phase === 'playing' && state.status.positionMs > 100, `Native output clock should advance while playing. Received ${JSON.stringify(state.status)}.`)
  assert(state.status.analysis.waveform.some((sample) => Math.abs(sample) > 0.0001), 'Native post-DSP analysis should contain a live waveform while the muted master stays silent.')
  await request({ type: 'pauseTransport' })
  const pausedAt = (await request({ type: 'getTransportStatus' })).status.positionMs
  await sleep(250)
  state = await request({ type: 'getTransportStatus' })
  assert(Math.abs(state.status.positionMs - pausedAt) < 30, 'Native clock should remain stable while paused.')
  await request({ type: 'seekTransport', positionMs: 7_700 })
  await request({ type: 'playTransport' })
  await sleep(700)
  state = await request({ type: 'getTransportStatus' })
  assert(state.status.currentTrackId === 'second', 'Gapless native queue should cross into the next track.')
  await request({ type: 'stopTransport' })
  state = await request({ type: 'getTransportStatus' })
  assert(state.status.phase === 'stopped' && state.status.positionMs === 0, 'Native Stop should return the current track to zero.')
  console.log(`Native transport smoke passed on ${state.status.outputDeviceId}; analysis ${state.status.analysis.waveform.length}/${state.status.analysis.spectrum.length}.`)
} catch (error) {
  if (process.env.TAPE_REQUIRE_AUDIO_DEVICE !== '1' && isMissingAudioDevice(error)) {
    console.warn(`Native transport hardware smoke skipped: ${String(error).split('\n')[0]}`)
  } else {
    throw error
  }
} finally {
  child.kill()
}
