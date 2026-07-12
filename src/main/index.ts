import { app, BrowserWindow, dialog, ipcMain, net, protocol, session } from 'electron'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { LibraryManager } from './library'
import type { AlbumAppearanceInput, LibrarySnapshot } from '../shared/library'
import { NativeMediaService, NATIVE_PROTOCOL_VERSION, resolveNativeMediaServicePath } from './nativeMediaService'
import { EnrichmentService, isAllowedProviderUrl } from './enrichment'
import type { TapeDspSettings } from '../shared/audio'
import { Diagnostics } from './diagnostics'
import type { NativeTransportTrackInput } from '../shared/transport'
import type { MixtapeHistory, MixtapeTrackRef, PersistedMixtapeRecord } from '../shared/mixtape'
import { UpdateController } from './updates'
import { isTrustedRendererUrl } from './rendererTrust'

const isDevelopment = Boolean(process.env.ELECTRON_RENDERER_URL)
let libraryManager: LibraryManager
let nativeMediaService: NativeMediaService
let enrichmentService: EnrichmentService
let visualizerWindow: BrowserWindow | null = null
const diagnostics = new Diagnostics()
const updateController = new UpdateController()

process.on('uncaughtExceptionMonitor', (error) => diagnostics.record('error', 'main-process', error.message))
process.on('unhandledRejection', (reason) => diagnostics.record('error', 'unhandled-promise', reason instanceof Error ? reason.message : String(reason)))

const MAX_PROVIDER_REDIRECTS = 5

async function providerFetch(url: string, init?: RequestInit): Promise<Response> {
  if (process.env.TAPE_TEST_ENRICHMENT !== '1') return fetchProviderWithValidatedRedirects(url, init)
  if (url.includes('musicbrainz.org/ws/2/release-group/')) return Response.json({
    'release-groups': [{
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Calibration Signals',
      score: 99,
      'first-release-date': '1983-01-01',
      'primary-type': 'Album',
      'artist-credit': [{ name: 'Unknown artist' }]
    }]
  })
  if (url.includes('coverartarchive.org/release-group/')) return Response.json({
    release: 'https://musicbrainz.org/release/22222222-2222-4222-8222-222222222222',
    images: [{
      id: '4242', front: true, approved: true,
      image: 'https://coverartarchive.org/release/22222222-2222-4222-8222-222222222222/4242.png',
      thumbnails: { '500': 'https://coverartarchive.org/release/22222222-2222-4222-8222-222222222222/4242-500.png' }
    }]
  })
  if (url.includes('coverartarchive.org/release/')) {
    const root = process.env.TAPE_TEST_DIALOG_ROOT
    if (!root) return new Response('Missing test artwork root', { status: 500 })
    const bytes = await readFile(join(root, 'Calibration Signals', 'cover.png'))
    return new Response(bytes, { headers: { 'content-type': 'image/png' } })
  }
  return new Response('Unexpected deterministic provider URL', { status: 404 })
}

function fetchProviderWithValidatedRedirects(url: string, init?: RequestInit): Promise<Response> {
  return new Promise((resolve, reject) => {
    const request = net.request({
      url,
      method: init?.method ?? 'GET',
      headers: Object.fromEntries(new Headers(init?.headers).entries()),
      credentials: 'omit',
      redirect: 'manual'
    })
    let redirects = 0
    let settled = false
    const settle = (callback: () => void): void => {
      if (settled) return
      settled = true
      callback()
    }

    request.on('redirect', (_statusCode, _method, redirectUrl) => {
      try {
        const destination = new URL(redirectUrl)
        redirects += 1
        if (redirects > MAX_PROVIDER_REDIRECTS) throw new Error('Provider returned too many redirects.')
        if (!isAllowedProviderUrl(destination)) throw new Error(`Provider redirected to a disallowed host: ${destination.hostname}`)
        // Electron requires this to happen inside the redirect callback.
        request.followRedirect()
      } catch (reason) {
        request.abort()
        settle(() => reject(reason))
      }
    })
    request.once('error', (error) => settle(() => reject(error)))
    request.once('response', (response) => {
      const chunks: Buffer[] = []
      response.on('data', (chunk: Buffer) => chunks.push(Buffer.from(chunk)))
      response.once('error', (error) => settle(() => reject(error)))
      response.once('end', () => {
        const headers = new Headers()
        for (const [name, value] of Object.entries(response.headers)) {
          if (Array.isArray(value)) value.forEach((item) => headers.append(name, item))
          else if (value !== undefined) headers.set(name, value)
        }
        settle(() => resolve(new Response(Buffer.concat(chunks), { status: response.statusCode, headers })))
      })
    })
    request.end()
  })
}

if (process.env.TAPE_USER_DATA_DIR) app.setPath('userData', process.env.TAPE_USER_DATA_DIR)

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tape-art',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true }
  }
])

function isTrustedSender(url: string): boolean {
  return isTrustedRendererUrl(url, {
    developmentUrl: isDevelopment ? process.env.ELECTRON_RENDERER_URL : undefined,
    productionEntryPath: join(__dirname, '../renderer/index.html')
  })
}

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 980,
    minHeight: 680,
    backgroundColor: '#15130f',
    title: 'Tape',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  window.once('ready-to-show', () => window.show())
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (!isTrustedSender(url)) event.preventDefault()
  })

  if (process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return window
}

function openVisualizerWindow(): void {
  if (visualizerWindow && !visualizerWindow.isDestroyed()) {
    visualizerWindow.show()
    visualizerWindow.focus()
    return
  }
  visualizerWindow = new BrowserWindow({
    width: 1080,
    height: 700,
    minWidth: 680,
    minHeight: 440,
    backgroundColor: '#080907',
    title: 'Tape · Visualizer',
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })
  const window = visualizerWindow
  window.once('ready-to-show', () => window.show())
  window.once('closed', () => { if (visualizerWindow === window) visualizerWindow = null })
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => { if (!isTrustedSender(url)) event.preventDefault() })
  if (process.env.ELECTRON_RENDERER_URL) {
    const url = new URL(process.env.ELECTRON_RENDERER_URL)
    url.searchParams.set('surface', 'visualizer')
    void window.loadURL(url.toString())
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'), { query: { surface: 'visualizer' } })
  }
}

function broadcastLibrary(snapshot: LibrarySnapshot): void {
  const decorated = enrichmentService?.decorate(snapshot) ?? snapshot
  BrowserWindow.getAllWindows().forEach((window) => {
    if (!window.isDestroyed()) window.webContents.send('library:changed', decorated)
  })
}

function trustedSenderUrl(event: Electron.IpcMainInvokeEvent): string {
  const senderUrl = event.senderFrame?.url
  if (!senderUrl || !isTrustedSender(senderUrl)) throw new Error('Untrusted IPC sender')
  return senderUrl
}

function registerLibraryIpc(): void {
  ipcMain.handle('library:get', async (event) => {
    trustedSenderUrl(event)
    return enrichmentService.decorate(await libraryManager.getSnapshot())
  })

  ipcMain.handle('library:choose-folders', async (event) => {
    trustedSenderUrl(event)

    const result = process.env.TAPE_TEST_DIALOG_ROOT
      ? { canceled: false, filePaths: [process.env.TAPE_TEST_DIALOG_ROOT] }
      : await dialog.showOpenDialog({
        title: 'Choose music folders',
        buttonLabel: 'Add to Tape',
        properties: ['openDirectory', 'multiSelections']
      })

    return enrichmentService.decorate(await (result.canceled ? libraryManager.getSnapshot() : libraryManager.addRoots(result.filePaths)))
  })

  ipcMain.handle('library:rescan', async (event) => {
    trustedSenderUrl(event)
    return enrichmentService.decorate(await libraryManager.rescan())
  })

  ipcMain.handle('library:cancel-scan', async (event) => {
    trustedSenderUrl(event)
    return enrichmentService.decorate(await libraryManager.cancelScan())
  })

  ipcMain.handle('library:remove-root', async (event, rootId: unknown) => {
    trustedSenderUrl(event)
    if (typeof rootId !== 'string' || rootId.length > 80) throw new Error('Invalid library root identifier')
    return enrichmentService.decorate(await libraryManager.removeRoot(rootId))
  })

  ipcMain.handle('library:repair-track', async (event, trackId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(trackId)) throw new Error('Invalid track identifier.')
    const result = process.env.TAPE_TEST_REPAIR_PATH
      ? { canceled: false, filePaths: [process.env.TAPE_TEST_REPAIR_PATH] }
      : await dialog.showOpenDialog({
        title: 'Locate the moved audio file',
        buttonLabel: 'Reconnect track',
        properties: ['openFile'],
        filters: [{ name: 'Audio files', extensions: ['mp3', 'm4a', 'mp4', 'aac', 'ogg', 'opus', 'flac', 'wav', 'wave', 'aif', 'aiff'] }]
      })
    if (result.canceled || !result.filePaths[0]) return enrichmentService.decorate(await libraryManager.getSnapshot())
    return enrichmentService.decorate(await libraryManager.repairTrack(trackId, result.filePaths[0]))
  })

  ipcMain.handle('library:forget-missing-track', async (event, trackId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(trackId)) throw new Error('Invalid track identifier.')
    return enrichmentService.decorate(await libraryManager.forgetMissingTrack(trackId))
  })

  ipcMain.handle('library:resolve-grouping', async (event, groupId: unknown, resolution: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(groupId) || !['merge', 'separate-by-folder'].includes(String(resolution))) throw new Error('Invalid grouping resolution.')
    return enrichmentService.decorate(await libraryManager.resolveGrouping(groupId, resolution as 'merge' | 'separate-by-folder'))
  })
}

function validShortId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= 100
}

const MIXTAPE_PROFILES = new Set(['C46', 'C60', 'C74', 'C90', 'C100', 'C110', 'C120'])
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const boundedText = (value: unknown, maximum: number): value is string => typeof value === 'string' && value.length <= maximum
const validColor = (value: unknown): value is string => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)

function validMixtapeTrack(value: unknown): value is MixtapeTrackRef {
  if (!value || typeof value !== 'object') return false
  const track = value as Record<string, unknown>
  return validShortId(track.trackId) && boundedText(track.title, 1_000) && boundedText(track.artist, 1_000)
    && finite(track.durationMs) && track.durationMs > 0 && track.durationMs <= 24 * 60 * 60 * 1_000
}

function validMixtapeSides(value: unknown): value is PersistedMixtapeRecord['tape']['sides'] {
  if (!value || typeof value !== 'object') return false
  const sides = value as Record<string, unknown>
  return ['A', 'B'].every((side) => Array.isArray(sides[side]) && sides[side].length <= 5_000 && sides[side].every(validMixtapeTrack))
}

function validArtworkLayer(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const layer = value as Record<string, unknown>
  if (!validShortId(layer.id) || !boundedText(layer.name, 500) || !finite(layer.opacity) || layer.opacity < 0 || layer.opacity > 1 || typeof layer.visible !== 'boolean') return false
  if (layer.surface !== undefined && !['jcard', 'case-front', 'label-a', 'label-b'].includes(String(layer.surface))) return false
  if (layer.kind === 'stroke') return ['brush', 'marker', 'eraser'].includes(String(layer.tool)) && validColor(layer.color) && finite(layer.size) && layer.size > 0 && layer.size <= 500 && Array.isArray(layer.points) && layer.points.length <= 200_000 && layer.points.every(finite)
  if (layer.kind === 'text') return boundedText(layer.text, 10_000) && validColor(layer.color) && [layer.fontSize, layer.x, layer.y, layer.rotation].every(finite)
  if (layer.kind === 'image') return boundedText(layer.dataUrl, 20 * 1024 * 1024) && /^data:image\/(?:png|jpeg|webp);base64,/i.test(layer.dataUrl) && [layer.x, layer.y, layer.width, layer.height, layer.rotation].every(finite)
  if (layer.kind === 'paper') return validColor(layer.color) && ['plain', 'lined', 'grid', 'kraft'].includes(String(layer.pattern)) && [layer.x, layer.y, layer.width, layer.height, layer.rotation].every(finite)
  if (layer.kind === 'sticker') return boundedText(layer.dataUrl, 20 * 1024 * 1024) && /^data:image\/(?:png|jpeg|webp);base64,/i.test(layer.dataUrl)
    && ['die-cut', 'round', 'square'].includes(String(layer.shape)) && validColor(layer.borderColor) && finite(layer.borderWidth) && layer.borderWidth >= 0 && layer.borderWidth <= 100
    && [layer.x, layer.y, layer.width, layer.height, layer.rotation].every(finite)
  return false
}

function validArtworkDocument(value: unknown): boolean {
  if (!value || typeof value !== 'object') return false
  const artwork = value as Record<string, unknown>
  return [1, 2].includes(Number(artwork.version)) && validColor(artwork.background)
    && (artwork.transparent === undefined || typeof artwork.transparent === 'boolean')
    && Array.isArray(artwork.layers) && artwork.layers.length <= 1_000 && artwork.layers.every(validArtworkLayer)
}

function artworkValidationIssue(value: unknown): string | null {
  if (!value || typeof value !== 'object') return 'craft document is not an object'
  const artwork = value as Record<string, unknown>
  if (![1, 2].includes(Number(artwork.version))) return 'unsupported craft document version'
  if (!validColor(artwork.background)) return 'invalid craft background color'
  if (artwork.transparent !== undefined && typeof artwork.transparent !== 'boolean') return 'invalid craft transparency flag'
  if (!Array.isArray(artwork.layers) || artwork.layers.length > 1_000) return 'invalid craft layer collection'
  const invalidIndex = artwork.layers.findIndex((layer) => !validArtworkLayer(layer))
  if (invalidIndex >= 0) {
    const layer = artwork.layers[invalidIndex] as Record<string, unknown> | undefined
    return `invalid ${String(layer?.kind ?? 'unknown')} craft layer at index ${invalidIndex}`
  }
  return null
}

function validMixtapeHistory(value: unknown): value is MixtapeHistory {
  if (!value || typeof value !== 'object') return false
  const history = value as Record<string, unknown>
  return ['past', 'future'].every((key) => Array.isArray(history[key]) && history[key].length <= 50 && history[key].every(validMixtapeSides))
}

function validMixtapeRecord(value: unknown): value is PersistedMixtapeRecord {
  if (!value || typeof value !== 'object') return false
  try { if (JSON.stringify(value).length > 32 * 1024 * 1024) return false } catch { return false }
  const record = value as Record<string, unknown>
  if (!record.tape || typeof record.tape !== 'object' || !validMixtapeHistory(record.history)) return false
  const tape = record.tape as Record<string, unknown>
  const artwork = tape.artwork as Record<string, unknown> | undefined
  return validShortId(tape.id) && boundedText(tape.title, 1_000) && MIXTAPE_PROFILES.has(String(tape.profileId))
    && validMixtapeSides(tape.sides) && (tape.sourceAlbumId === null || validShortId(tape.sourceAlbumId))
    && boundedText(tape.createdAt, 64) && boundedText(tape.updatedAt, 64)
    && validArtworkDocument(artwork)
}

function registerMixtapeIpc(): void {
  ipcMain.handle('mixtape:list', (event) => {
    trustedSenderUrl(event)
    return libraryManager.mixtapes().filter(validMixtapeRecord)
  })
  ipcMain.handle('mixtape:save', (event, record: unknown) => {
    trustedSenderUrl(event)
    if (!validMixtapeRecord(record)) throw new Error('Invalid mixtape document.')
    libraryManager.saveMixtape(record)
  })
  ipcMain.handle('mixtape:delete', (event, tapeId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(tapeId)) throw new Error('Invalid mixtape identifier.')
    libraryManager.deleteMixtape(tapeId)
  })
}

function registerWindowIpc(): void {
  ipcMain.handle('window:open-visualizer', (event) => {
    trustedSenderUrl(event)
    openVisualizerWindow()
  })
}

function registerEnrichmentIpc(): void {
  ipcMain.handle('enrichment:get-settings', (event) => {
    trustedSenderUrl(event)
    return enrichmentService.settings()
  })
  ipcMain.handle('enrichment:set-enabled', async (event, enabled: unknown) => {
    trustedSenderUrl(event)
    if (typeof enabled !== 'boolean') throw new Error('Invalid enrichment preference.')
    return enrichmentService.setEnabled(enabled)
  })
  ipcMain.handle('enrichment:cache-info', (event) => {
    trustedSenderUrl(event)
    return enrichmentService.cacheInfo()
  })
  ipcMain.handle('enrichment:clear-cache', async (event) => {
    trustedSenderUrl(event)
    const info = await enrichmentService.clearCache()
    broadcastLibrary(await libraryManager.getSnapshot())
    return info
  })
  ipcMain.handle('enrichment:search', async (event, albumId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(albumId)) throw new Error('Invalid album identifier.')
    const snapshot = await libraryManager.getSnapshot()
    const album = snapshot.albums.find((candidate) => candidate.id === albumId)
    if (!album) throw new Error('Album is not in the current library.')
    return enrichmentService.search(album)
  })
  ipcMain.handle('enrichment:approve', async (event, albumId: unknown, candidateId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(albumId) || !validShortId(candidateId)) throw new Error('Invalid artwork approval request.')
    const snapshot = await libraryManager.getSnapshot()
    if (!snapshot.albums.some((album) => album.id === albumId)) throw new Error('Album is not in the current library.')
    await enrichmentService.approve(albumId, candidateId)
    const decorated = enrichmentService.decorate(snapshot)
    broadcastLibrary(snapshot)
    return decorated
  })
  ipcMain.handle('enrichment:restore-local-artwork', async (event, albumId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(albumId)) throw new Error('Invalid album identifier.')
    const snapshot = await libraryManager.getSnapshot()
    if (!snapshot.albums.some((album) => album.id === albumId)) throw new Error('Album is not in the current library.')
    await enrichmentService.restoreLocalArtwork(albumId)
    const decorated = enrichmentService.decorate(snapshot)
    broadcastLibrary(snapshot)
    return decorated
  })
}

function validAppearance(value: unknown): value is AlbumAppearanceInput {
  if (!value || typeof value !== 'object') return false
  try { if (JSON.stringify(value).length > 32 * 1024 * 1024) return false } catch { return false }
  const item = value as Record<string, unknown>
  const color = (candidate: unknown): candidate is string => typeof candidate === 'string' && /^#[0-9a-f]{6}$/i.test(candidate)
  return ['archive', 'smoke', 'signal', 'custom'].includes(String(item.presetId))
    && color(item.primaryColor) && color(item.secondaryColor) && color(item.paperColor)
    && ['artwork', 'fit', 'behind-text', 'full-bleed', 'bordered', 'none'].includes(String(item.imageMode))
    && ['editorial', 'mono'].includes(String(item.typography))
    && typeof item.wear === 'number' && Number.isFinite(item.wear) && item.wear >= 0 && item.wear <= 1
    && (item.craft === undefined || validArtworkDocument(item.craft))
}

function registerAppearanceIpc(): void {
  ipcMain.handle('appearance:update', async (event, albumId: unknown, appearance: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(albumId) || !validAppearance(appearance)) {
      const craft = appearance && typeof appearance === 'object' ? (appearance as Record<string, unknown>).craft : undefined
      throw new Error(`Invalid album appearance document${craft === undefined ? '.' : `: ${artworkValidationIssue(craft) ?? 'invalid case settings'}.`}`)
    }
    return enrichmentService.decorate(await libraryManager.updateAlbumAppearance(albumId, appearance))
  })
  ipcMain.handle('appearance:choose-image', async (event, albumId: unknown) => {
    trustedSenderUrl(event)
    if (!validShortId(albumId)) throw new Error('Invalid album identifier.')
    const result = process.env.TAPE_TEST_APPEARANCE_IMAGE
      ? { canceled: false, filePaths: [process.env.TAPE_TEST_APPEARANCE_IMAGE] }
      : await dialog.showOpenDialog({
        title: 'Choose a case image', buttonLabel: 'Copy into Tape', properties: ['openFile'],
        filters: [{ name: 'Images', extensions: ['jpg', 'jpeg', 'png', 'webp'] }]
      })
    if (result.canceled || !result.filePaths[0]) return enrichmentService.decorate(await libraryManager.getSnapshot())
    return enrichmentService.decorate(await libraryManager.setAlbumAppearanceImage(albumId, result.filePaths[0]))
  })
}

function registerDiagnosticsIpc(): void {
  ipcMain.handle('diagnostics:export', async (event) => {
    trustedSenderUrl(event)
    const deterministicPath = process.env.TAPE_TEST_DIAGNOSTICS_PATH
    const result = deterministicPath
      ? { canceled: false, filePath: deterministicPath }
      : await dialog.showSaveDialog({
        title: 'Export Tape diagnostics',
        buttonLabel: 'Export report',
        defaultPath: join(app.getPath('documents'), `tape-diagnostics-${new Date().toISOString().slice(0, 10)}.json`),
        filters: [{ name: 'JSON diagnostic report', extensions: ['json'] }]
      })
    if (result.canceled || !result.filePath) return { canceled: true }
    const transportStatus = await nativeMediaService.getTransportStatus().catch(() => undefined)
    const outputDevices = await nativeMediaService.listOutputDevices().catch(() => undefined)
    await diagnostics.export(result.filePath, await libraryManager.getSnapshot(), {
      available: nativeMediaService.available,
      running: nativeMediaService.running,
      protocolVersion: NATIVE_PROTOCOL_VERSION,
      transportPhase: transportStatus?.phase,
      selectedOutputDeviceId: transportStatus?.outputDeviceId,
      outputDeviceCount: outputDevices?.devices.length
    })
    return { canceled: false, filePath: result.filePath }
  })
}

function validDspSettings(value: unknown): value is TapeDspSettings {
  if (!value || typeof value !== 'object') return false
  const item = value as Record<string, unknown>
  const unit = (candidate: unknown): candidate is number => typeof candidate === 'number' && Number.isFinite(candidate) && candidate >= 0 && candidate <= 1
  return ['typeI', 'typeIi', 'typeIv'].includes(String(item.tapeType))
    && unit(item.saturation) && unit(item.hiss) && unit(item.wowFlutter) && unit(item.headCharacter) && unit(item.stereoImperfection)
}

function validTransportTracks(value: unknown): value is NativeTransportTrackInput[] {
  return Array.isArray(value) && value.length > 0 && value.length <= 10_000 && value.every((track) => {
    if (!track || typeof track !== 'object') return false
    const item = track as Record<string, unknown>
    return validShortId(item.id) && (item.dsp === undefined || validDspSettings(item.dsp))
  })
}

function registerTransportIpc(): void {
  ipcMain.handle('transport:configure', async (event, tracks: unknown, startIndex: unknown) => {
    trustedSenderUrl(event)
    if (!validTransportTracks(tracks) || !Number.isInteger(startIndex) || Number(startIndex) < 0 || Number(startIndex) >= tracks.length) throw new Error('Invalid native transport queue.')
    const snapshot = await libraryManager.getSnapshot()
    const libraryTracks = new Map(snapshot.albums.flatMap((album) => album.tracks).map((track) => [track.id, track]))
    const nativeTracks = tracks.map((requested) => {
      const track = libraryTracks.get(requested.id)
      const source = libraryManager.mediaSource(requested.id)
      if (!track || !source || !track.available) throw new Error(`Track ${requested.id} is not an available library source.`)
      return { id: track.id, sourcePath: source.filePath, durationMs: track.durationMs, dsp: requested.dsp }
    })
    return nativeMediaService.configureTransport(nativeTracks, Number(startIndex))
  })
  ipcMain.handle('transport:play', (event) => { trustedSenderUrl(event); return nativeMediaService.playTransport() })
  ipcMain.handle('transport:pause', (event) => { trustedSenderUrl(event); return nativeMediaService.pauseTransport() })
  ipcMain.handle('transport:stop', (event) => { trustedSenderUrl(event); return nativeMediaService.stopTransport() })
  ipcMain.handle('transport:status', (event) => { trustedSenderUrl(event); return nativeMediaService.getTransportStatus() })
  ipcMain.handle('transport:seek', (event, positionMs: unknown) => {
    trustedSenderUrl(event)
    if (typeof positionMs !== 'number' || !Number.isFinite(positionMs) || positionMs < 0 || positionMs > 24 * 60 * 60 * 1000) throw new Error('Invalid transport seek position.')
    return nativeMediaService.seekTransport(Math.round(positionMs))
  })
  ipcMain.handle('transport:select-track', (event, index: unknown) => {
    trustedSenderUrl(event)
    if (!Number.isInteger(index) || Number(index) < 0 || Number(index) > 10_000) throw new Error('Invalid transport track index.')
    return nativeMediaService.selectTransportTrack(Number(index))
  })
  ipcMain.handle('transport:set-gain', (event, volume: unknown, balance: unknown) => {
    trustedSenderUrl(event)
    if (typeof volume !== 'number' || !Number.isFinite(volume) || typeof balance !== 'number' || !Number.isFinite(balance)) throw new Error('Invalid transport gain.')
    return nativeMediaService.setTransportGain(Math.max(0, Math.min(1, volume)), Math.max(-1, Math.min(1, balance)))
  })
  ipcMain.handle('transport:list-devices', (event) => { trustedSenderUrl(event); return nativeMediaService.listOutputDevices() })
  ipcMain.handle('transport:select-device', (event, deviceId: unknown) => {
    trustedSenderUrl(event)
    if (typeof deviceId !== 'string' || !deviceId || deviceId.length > 512) throw new Error('Invalid audio output identifier.')
    return nativeMediaService.selectOutputDevice(deviceId)
  })
  if (process.env.TAPE_TEST_NATIVE_RESTART === '1') {
    ipcMain.handle('transport:test-restart', (event) => {
      trustedSenderUrl(event)
      nativeMediaService.stop()
    })
  }
}

function registerArtworkProtocol(): void {
  protocol.handle('tape-art', async (request) => {
    const url = new URL(request.url)
    if (!['album', 'custom'].includes(url.hostname)) return new Response('Not found', { status: 404 })
    const albumId = decodeURIComponent(url.pathname.slice(1))
    const artworkPath = url.hostname === 'custom' ? libraryManager.appearanceImagePath(albumId) : enrichmentService.artworkPath(albumId)
    if (!artworkPath) return new Response('Artwork is not approved', { status: 404 })
    const response = await net.fetch(pathToFileURL(artworkPath).href)
    const headers = new Headers(response.headers)
    headers.set('Access-Control-Allow-Origin', '*')
    headers.set('Cross-Origin-Resource-Policy', 'cross-origin')
    return new Response(response.body, { status: response.status, headers })
  })
}

function registerUpdateIpc(): void {
  ipcMain.handle('updates:status', (event) => { trustedSenderUrl(event); return updateController.getStatus() })
  ipcMain.handle('updates:check', (event) => { trustedSenderUrl(event); return updateController.check() })
  ipcMain.handle('updates:download', (event) => { trustedSenderUrl(event); return updateController.download() })
  ipcMain.handle('updates:install', (event) => { trustedSenderUrl(event); updateController.install() })
}

app.enableSandbox()

app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_webContents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)

  enrichmentService = new EnrichmentService(app.getPath('userData'), providerFetch)
  await enrichmentService.initialize()
  libraryManager = new LibraryManager(app.getPath('userData'), broadcastLibrary)
  nativeMediaService = new NativeMediaService(resolveNativeMediaServicePath())
  await libraryManager.initialize()
  diagnostics.record('info', 'startup', `Tape ${app.getVersion()} initialized; native service available: ${nativeMediaService.available}`)
  registerLibraryIpc()
  registerEnrichmentIpc()
  registerAppearanceIpc()
  registerMixtapeIpc()
  registerWindowIpc()
  registerDiagnosticsIpc()
  registerTransportIpc()
  registerUpdateIpc()
  registerArtworkProtocol()
  updateController.initialize()

  createWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  nativeMediaService?.stop()
  libraryManager?.close()
})
