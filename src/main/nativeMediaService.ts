import { decode, encode } from '@msgpack/msgpack'
import { app } from 'electron'
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import type { NativeOutputDevice, NativeTransportStatus } from '../shared/transport'

export const NATIVE_PROTOCOL_VERSION = 4
const MAX_RESPONSE_BYTES = 8 * 1024 * 1024

interface ResponseEnvelope {
  protocolVersion: number
  requestId: string
  result:
    | { type: 'pong'; serviceVersion: string }
    | { type: 'mediaDecoded'; summary: NativeDecodeSummary }
    | { type: 'tapeDspRendered'; summary: NativeDecodeSummary }
    | { type: 'transportConfigured'; status: NativeTransportStatus }
    | { type: 'transportState'; status: NativeTransportStatus }
    | { type: 'outputDevices'; devices: NativeOutputDevice[]; selectedDeviceId: string }
    | { type: 'error'; code: string; message: string }
}

interface PendingRequest {
  resolve: (response: ResponseEnvelope['result']) => void
  reject: (reason: Error) => void
}

export interface NativeDecodeSummary {
  outputPath: string
  sampleRate: number
  channels: number
  frames: number
  pcmFormat: string
}

export interface NativeTapeDspSettings {
  tapeType: 'typeI' | 'typeIi' | 'typeIv'
  saturation: number
  hiss: number
  wowFlutter: number
  headCharacter: number
  stereoImperfection: number
}

export function resolveNativeMediaServicePath(): string {
  if (process.env.TAPE_MEDIA_SERVICE_PATH) return process.env.TAPE_MEDIA_SERVICE_PATH
  const executable = process.platform === 'win32' ? 'tape-media-service.exe' : 'tape-media-service'
  return app.isPackaged
    ? join(process.resourcesPath, 'bin', executable)
    : join(app.getAppPath(), 'target', 'debug', executable)
}

export class NativeMediaService {
  private child: ChildProcessWithoutNullStreams | null = null
  private startPromise: Promise<void> | null = null
  private incoming = Buffer.alloc(0)
  private readonly pending = new Map<string, PendingRequest>()

  constructor(private readonly executablePath: string) {}

  get available(): boolean {
    return existsSync(this.executablePath)
  }

  get running(): boolean {
    return this.child !== null
  }

  async start(): Promise<void> {
    if (this.child) return
    if (this.startPromise) return this.startPromise
    this.startPromise = this.launch().finally(() => {
      this.startPromise = null
    })
    return this.startPromise
  }

  async decodeToWav(sourcePath: string, destinationPath: string): Promise<NativeDecodeSummary> {
    const result = await this.request({ type: 'decodeToWav', sourcePath, destinationPath })
    if (result.type !== 'mediaDecoded') throw new Error(`Unexpected native media response: ${result.type}`)
    return result.summary
  }

  async renderTapeDsp(sourcePath: string, destinationPath: string, settings: NativeTapeDspSettings): Promise<NativeDecodeSummary> {
    const result = await this.request({ type: 'renderTapeDsp', sourcePath, destinationPath, settings })
    if (result.type !== 'tapeDspRendered') throw new Error(`Unexpected native DSP response: ${result.type}`)
    return result.summary
  }

  async configureTransport(tracks: Array<{ id: string; sourcePath: string; durationMs: number; dsp?: NativeTapeDspSettings }>, startIndex: number): Promise<NativeTransportStatus> {
    const result = await this.request({ type: 'configureTransport', tracks, startIndex })
    if (result.type !== 'transportConfigured') throw new Error(`Unexpected native transport response: ${result.type}`)
    return result.status
  }

  async playTransport(): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'playTransport' }) }
  async pauseTransport(): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'pauseTransport' }) }
  async stopTransport(): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'stopTransport' }) }
  async seekTransport(positionMs: number): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'seekTransport', positionMs }) }
  async selectTransportTrack(index: number): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'selectTransportTrack', index }) }
  async setTransportGain(volume: number, balance: number): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'setTransportGain', volume, balance }) }
  async getTransportStatus(): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'getTransportStatus' }) }
  async selectOutputDevice(deviceId: string): Promise<NativeTransportStatus> { return this.transportCommand({ type: 'selectOutputDevice', deviceId }) }

  async listOutputDevices(): Promise<{ devices: NativeOutputDevice[]; selectedDeviceId: string }> {
    const result = await this.request({ type: 'listOutputDevices' })
    if (result.type !== 'outputDevices') throw new Error(`Unexpected output-device response: ${result.type}`)
    return { devices: result.devices, selectedDeviceId: result.selectedDeviceId }
  }

  stop(): void {
    const child = this.child
    this.child = null
    child?.kill()
    this.rejectAll(new Error('Native media service stopped.'))
  }

  private async launch(): Promise<void> {
    if (!this.available) throw new Error(`Native media service is missing at ${this.executablePath}`)
    const child = spawn(this.executablePath, [], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true })
    this.child = child
    this.incoming = Buffer.alloc(0)
    child.stdout.on('data', (chunk: Buffer) => this.consume(chunk))
    child.stderr.on('data', (chunk: Buffer) => {
      const message = chunk.toString('utf8').trim()
      if (message) console.error(`[native-media] ${message}`)
    })
    child.once('error', (error) => {
      if (this.child !== child) return
      this.child = null
      this.rejectAll(error)
    })
    child.once('exit', (code, signal) => {
      if (this.child !== child) return
      this.child = null
      this.rejectAll(new Error(`Native media service exited (${code ?? signal ?? 'unknown'}).`))
    })
    const pong = await this.requestStarted({ type: 'ping' })
    if (pong.type !== 'pong') throw new Error('Native media service did not complete its handshake.')
  }

  private async request(command: Record<string, unknown>): Promise<ResponseEnvelope['result']> {
    await this.start()
    return this.requestStarted(command)
  }

  private async transportCommand(command: Record<string, unknown>): Promise<NativeTransportStatus> {
    const result = await this.request(command)
    if (result.type !== 'transportState') throw new Error(`Unexpected native transport response: ${result.type}`)
    return result.status
  }

  private requestStarted(command: Record<string, unknown>): Promise<ResponseEnvelope['result']> {
    const child = this.child
    if (!child) return Promise.reject(new Error('Native media service is not running.'))
    const requestId = randomUUID()
    const payload = Buffer.from(encode({ protocolVersion: NATIVE_PROTOCOL_VERSION, requestId, command }))
    const header = Buffer.allocUnsafe(4)
    header.writeUInt32LE(payload.byteLength)
    return new Promise((resolve, reject) => {
      this.pending.set(requestId, { resolve, reject })
      child.stdin.write(Buffer.concat([header, payload]), (error) => {
        if (!error) return
        this.pending.delete(requestId)
        reject(error)
      })
    })
  }

  private consume(chunk: Buffer): void {
    this.incoming = Buffer.concat([this.incoming, chunk])
    while (this.incoming.byteLength >= 4) {
      const frameLength = this.incoming.readUInt32LE(0)
      if (frameLength > MAX_RESPONSE_BYTES) {
        this.stop()
        return
      }
      if (this.incoming.byteLength < frameLength + 4) return
      const frame = this.incoming.subarray(4, 4 + frameLength)
      this.incoming = this.incoming.subarray(4 + frameLength)
      let response: ResponseEnvelope
      try {
        response = decode(frame) as ResponseEnvelope
      } catch (reason) {
        this.rejectAll(reason instanceof Error ? reason : new Error('Invalid native media response.'))
        continue
      }
      const pending = this.pending.get(response.requestId)
      if (!pending) continue
      this.pending.delete(response.requestId)
      if (response.protocolVersion !== NATIVE_PROTOCOL_VERSION) {
        pending.reject(new Error('Native media protocol version mismatch.'))
      } else if (response.result.type === 'error') {
        pending.reject(new Error(`${response.result.code}: ${response.result.message}`))
      } else {
        pending.resolve(response.result)
      }
    }
  }

  private rejectAll(error: Error): void {
    for (const pending of this.pending.values()) pending.reject(error)
    this.pending.clear()
  }
}
