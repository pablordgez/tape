import chokidar, { type FSWatcher } from 'chokidar'
import { createHash } from 'node:crypto'
import { copyFile, mkdir, opendir, readFile, realpath, stat } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, parse, relative, resolve } from 'node:path'
import { parseFile, selectCover, type IAudioMetadata } from 'music-metadata'
import type {
  LibraryAlbum,
  AlbumAppearanceInput,
  LibraryIssue,
  LibraryGroupingIssue,
  LibraryRoot,
  LibraryScanProgress,
  LibrarySnapshot,
  LibraryTrack,
  GroupingResolution
} from '../shared/library'
import { fingerprintMediaFile, LibraryCatalog, type CatalogCandidate } from './libraryCatalog'
import type { PersistedMixtapeRecord } from '../shared/mixtape'

const AUDIO_EXTENSIONS = new Set(['.mp3', '.m4a', '.mp4', '.aac', '.ogg', '.opus', '.flac', '.wav', '.wave', '.aif', '.aiff'])
const ARTWORK_NAMES = ['cover.jpg', 'cover.jpeg', 'cover.png', 'folder.jpg', 'folder.jpeg', 'front.jpg', 'front.png']

interface PersistedLibrary {
  roots: string[]
}

export interface ParsedTrack {
  track: LibraryTrack
  filePath: string
  pathKey: string
  rootId: string
  fingerprint: string
  sizeBytes: number
  mtimeMs: number
  artworkUrl?: string
  year?: number
  releaseKey?: string
  releaseFolder: string
}

interface PersistedTrackMetadata {
  track: LibraryTrack
  year?: number
  releaseKey?: string
  releaseFolder?: string
  artworkUrl?: string
}

export interface MediaSource {
  filePath: string
  playbackMode: 'direct' | 'native'
}

const hash = (value: string): string => createHash('sha1').update(value).digest('hex')
const normalizedIdentity = (filePath: string): string =>
  process.platform === 'win32' ? resolve(filePath).toLocaleLowerCase() : resolve(filePath)

export async function canonicalizeLibraryRoot(root: string, requireExistingDirectory = true): Promise<string> {
  const absolute = resolve(root)
  try {
    const canonical = await realpath(absolute)
    const rootStat = await stat(canonical)
    if (!rootStat.isDirectory()) throw new Error('Library roots must be folders.')
    return canonical
  } catch (reason) {
    if (requireExistingDirectory) throw reason
    return absolute
  }
}

async function canonicalizeLibraryRoots(roots: readonly string[], requireExistingDirectory: boolean): Promise<string[]> {
  const canonical = await Promise.all(roots.map((root) => canonicalizeLibraryRoot(root, requireExistingDirectory)))
  return Array.from(new Map(canonical.map((root) => [normalizedIdentity(root), root])).values())
}

function makePalette(seed: string): readonly [string, string, string] {
  const bytes = createHash('sha1').update(seed).digest()
  const hue = bytes[0] ?? 24
  const secondaryHue = (hue + 76 + (bytes[1] ?? 0) / 4) % 360
  return [
    `hsl(${hue}, 55%, 48%)`,
    `hsl(${secondaryHue}, 33%, 19%)`,
    `hsl(${(hue + 28) % 360}, 42%, 82%)`
  ]
}

class ScanCancelledError extends Error {
  constructor() { super('Library scan canceled.'); this.name = 'ScanCancelledError' }
}

function throwIfScanCanceled(signal: AbortSignal): void {
  if (signal.aborted) throw new ScanCancelledError()
}

async function collectAudioFiles(root: string, signal: AbortSignal, onProgress: (count: number) => void): Promise<string[]> {
  const files: string[] = []
  const directories = [root]

  while (directories.length) {
    throwIfScanCanceled(signal)
    const directory = directories.pop()
    if (!directory) continue
    const handle = await opendir(directory)

    for await (const entry of handle) {
      throwIfScanCanceled(signal)
      const entryPath = join(directory, entry.name)
      if (entry.isDirectory()) directories.push(entryPath)
      if (entry.isFile() && AUDIO_EXTENSIONS.has(extname(entry.name).toLocaleLowerCase())) {
        files.push(entryPath)
        onProgress(files.length)
      }
    }
  }

  return files
}

function artworkDataUrl(metadata: IAudioMetadata): string | undefined {
  const picture = selectCover(metadata.common.picture)
  if (!picture || picture.data.byteLength > 12 * 1024 * 1024) return undefined
  return `data:${picture.format};base64,${Buffer.from(picture.data).toString('base64')}`
}

async function localArtwork(folder: string, cache: Map<string, string | undefined>): Promise<string | undefined> {
  if (cache.has(folder)) return cache.get(folder)

  for (const filename of ARTWORK_NAMES) {
    try {
      const data = await readFile(join(folder, filename))
      const mime = filename.endsWith('.png') ? 'image/png' : 'image/jpeg'
      const url = `data:${mime};base64,${data.toString('base64')}`
      cache.set(folder, url)
      return url
    } catch {
      // Try the next conventional artwork name.
    }
  }

  cache.set(folder, undefined)
  return undefined
}

async function parseTrack(filePath: string, rootId: string, artworkCache: Map<string, string | undefined>): Promise<ParsedTrack> {
  const fingerprint = await fingerprintMediaFile(filePath)
  const metadata = await parseFile(filePath, { duration: true, skipCovers: false })
  const folder = dirname(filePath)
  const title = metadata.common.title?.trim() || parse(filePath).name
  const album = metadata.common.album?.trim() || basename(folder)
  const artist = metadata.common.artist?.trim() || metadata.common.artists?.join(', ') || 'Unknown artist'
  const albumArtist = metadata.common.albumartist?.trim() || artist
  const common = metadata.common as unknown as Record<string, unknown>
  const releaseKey = [common.musicbrainz_albumid, common.barcode, common.catalognumber]
    .flatMap((value) => Array.isArray(value) ? value : [value])
    .find((value): value is string => typeof value === 'string' && value.trim().length > 0)
    ?.trim()
  const leafFolder = basename(folder)
  const releaseFolder = /^(?:cd|disc|disk|side|volume|vol)[\s._-]*\d+$/i.test(leafFolder) ? dirname(folder) : folder
  const embeddedArtwork = artworkDataUrl(metadata)
  const extension = extname(filePath).toLocaleLowerCase()
  const codec = metadata.format.codec?.toLocaleLowerCase() ?? ''
  const playbackMode: LibraryTrack['playbackMode'] = extension === '.aif'
    || extension === '.aiff'
    || codec.includes('alac')
    || (metadata.format.sampleRate ?? 0) > 48_000
    || (metadata.format.bitsPerSample ?? 0) > 16
    ? 'native'
    : 'direct'

  return {
    filePath,
    pathKey: normalizedIdentity(filePath),
    rootId,
    ...fingerprint,
    artworkUrl: embeddedArtwork || (await localArtwork(folder, artworkCache)),
    year: metadata.common.year,
    releaseKey,
    releaseFolder: normalizedIdentity(releaseFolder),
    track: {
      id: '',
      title,
      artist,
      album,
      albumArtist,
      durationMs: Math.max(0, Math.round((metadata.format.duration ?? 0) * 1000)),
      trackNumber: metadata.common.track.no ?? 0,
      discNumber: metadata.common.disk.no ?? 1,
      format: extname(filePath).slice(1).toLocaleUpperCase(),
      codec: metadata.format.codec,
      sampleRate: metadata.format.sampleRate,
      bitDepth: metadata.format.bitsPerSample,
      bitrate: metadata.format.bitrate,
      playbackMode,
      available: true,
      lastKnownPath: filePath
    }
  }
}

async function parseFiles(
  files: string[],
  rootId: string,
  artworkCache: Map<string, string | undefined>,
  signal: AbortSignal,
  reuseTrack: (filePath: string, rootId: string) => Promise<ParsedTrack | undefined>,
  onProgress: () => void
): Promise<PromiseSettledResult<ParsedTrack>[]> {
  const results = new Array<PromiseSettledResult<ParsedTrack>>(files.length)
  let cursor = 0
  const workerCount = Math.min(8, Math.max(1, files.length))

  await Promise.all(Array.from({ length: workerCount }, async () => {
    while (cursor < files.length) {
      throwIfScanCanceled(signal)
      const index = cursor
      cursor += 1
      const filePath = files[index]
      if (!filePath) continue
      try {
        const testDelayMs = Number(process.env.TAPE_TEST_SCAN_DELAY_MS ?? 0)
        if (testDelayMs > 0 && Number.isFinite(testDelayMs)) await new Promise((resolveDelay) => setTimeout(resolveDelay, Math.min(250, testDelayMs)))
        throwIfScanCanceled(signal)
        results[index] = { status: 'fulfilled', value: (await reuseTrack(filePath, rootId)) ?? await parseTrack(filePath, rootId, artworkCache) }
      } catch (reason) {
        if (reason instanceof ScanCancelledError) throw reason
        results[index] = { status: 'rejected', reason }
      } finally {
        onProgress()
      }
    }
  }))

  return results
}

export function groupAlbums(parsedTracks: ParsedTrack[], overrides: ReadonlyMap<string, GroupingResolution> = new Map()): { albums: LibraryAlbum[]; groupingIssues: LibraryGroupingIssue[] } {
  const groups = new Map<string, ParsedTrack[]>()
  const folderArtistHints = new Map<string, Set<string>>()
  for (const parsedTrack of parsedTracks) {
    if (parsedTrack.track.albumArtist.toLocaleLowerCase() === 'unknown artist') continue
    const hintKey = `${parsedTrack.releaseFolder}\u0000${parsedTrack.track.album.toLocaleLowerCase()}`
    const artists = folderArtistHints.get(hintKey)
    if (artists) artists.add(parsedTrack.track.albumArtist)
    else folderArtistHints.set(hintKey, new Set([parsedTrack.track.albumArtist]))
  }
  for (const parsedTrack of parsedTracks) {
    const { album, albumArtist } = parsedTrack.track
    const hints = folderArtistHints.get(`${parsedTrack.releaseFolder}\u0000${album.toLocaleLowerCase()}`)
    const resolvedAlbumArtist = albumArtist.toLocaleLowerCase() === 'unknown artist' && hints?.size === 1 ? [...hints][0]! : albumArtist
    const key = `${resolvedAlbumArtist.toLocaleLowerCase()}\u0000${album.toLocaleLowerCase()}`
    const existing = groups.get(key)
    if (existing) existing.push(parsedTrack)
    else groups.set(key, [parsedTrack])
  }

  const groupingIssues: LibraryGroupingIssue[] = []
  const albumGroups: Array<{ groupKey: string; entries: ParsedTrack[]; edition?: string }> = []

  for (const [baseKey, entries] of groups) {
    const issueId = hash(baseKey)
    const releaseFolders = Array.from(new Set(entries.map((entry) => entry.releaseFolder)))
    const metadataKeys = Array.from(new Set(entries.map((entry) => entry.releaseKey ? `release:${entry.releaseKey.toLocaleLowerCase()}` : entry.year ? `year:${entry.year}` : '').filter(Boolean)))
    const override = overrides.get(issueId)

    if (releaseFolders.length > 1 && metadataKeys.length <= 1 && !override) {
      const first = entries[0]
      if (first) groupingIssues.push({
        id: issueId,
        albumTitle: first.track.album,
        albumArtist: first.track.albumArtist,
        folderNames: releaseFolders.map((folder) => basename(folder)).sort((left, right) => left.localeCompare(right))
      })
    }

    let partition: (entry: ParsedTrack) => string
    if (override === 'merge') partition = () => 'merged'
    else if (override === 'separate-by-folder') partition = (entry) => `folder:${entry.releaseFolder}`
    else if (metadataKeys.length > 1) partition = (entry) => entry.releaseKey ? `release:${entry.releaseKey.toLocaleLowerCase()}` : entry.year ? `year:${entry.year}` : `folder:${entry.releaseFolder}`
    else partition = () => 'merged'

    const partitions = new Map<string, ParsedTrack[]>()
    entries.forEach((entry) => {
      const key = partition(entry)
      const bucket = partitions.get(key)
      if (bucket) bucket.push(entry)
      else partitions.set(key, [entry])
    })
    for (const [partitionKey, partitionEntries] of partitions) {
      const edition = partitions.size > 1
        ? partitionKey.startsWith('year:') ? partitionKey.slice(5)
          : partitionKey.startsWith('folder:') ? basename(partitionKey.slice(7))
            : partitionEntries[0]?.year?.toString() ?? 'Edition'
        : undefined
      albumGroups.push({ groupKey: partitions.size > 1 ? `${baseKey}\u0000edition:${partitionKey}` : baseKey, entries: partitionEntries, edition })
    }
  }

  const albums = albumGroups.map(({ groupKey, entries, edition }) => {
    entries.sort((left, right) =>
      left.track.discNumber - right.track.discNumber
      || left.track.trackNumber - right.track.trackNumber
      || left.track.title.localeCompare(right.track.title)
    )
    const first = entries.find((entry) => entry.track.albumArtist.toLocaleLowerCase() !== 'unknown artist') ?? entries[0]
    if (!first) throw new Error('Album group unexpectedly empty')
    const id = hash(groupKey)

    return {
      id,
      title: first.track.album,
      artist: first.track.albumArtist,
      year: entries.find((entry) => entry.year)?.year,
      edition,
      palette: makePalette(groupKey),
      catalog: `TP-${id.slice(0, 5).toUpperCase()}`,
      artworkUrl: entries.find((entry) => entry.artworkUrl)?.artworkUrl,
      tracks: entries.map((entry) => entry.track)
    }
  }).sort((left, right) => left.artist.localeCompare(right.artist) || left.title.localeCompare(right.title) || (left.edition ?? '').localeCompare(right.edition ?? ''))

  return { albums, groupingIssues }
}

export class LibraryManager {
  private readonly statePath: string
  private readonly catalog: LibraryCatalog
  private readonly mediaSources = new Map<string, MediaSource>()
  private roots: string[] = []
  private snapshot: LibrarySnapshot = { roots: [], albums: [], issues: [], groupingIssues: [], scanning: false }
  private watcher: FSWatcher | null = null
  private scanPromise: Promise<LibrarySnapshot> | null = null
  private scanAbortController: AbortController | null = null
  private lastProgressBroadcast = 0
  private watchTimer: NodeJS.Timeout | null = null

  constructor(private readonly userDataPath: string, private readonly onChanged: (snapshot: LibrarySnapshot) => void) {
    this.statePath = join(userDataPath, 'library.json')
    this.catalog = new LibraryCatalog(join(userDataPath, 'library.sqlite3'))
  }

  async initialize(): Promise<void> {
    this.roots = await canonicalizeLibraryRoots(this.catalog.loadRoots(), false)
    if (!this.roots.length) {
      try {
        const persisted = JSON.parse(await readFile(this.statePath, 'utf8')) as PersistedLibrary
        this.roots = Array.isArray(persisted.roots) ? await canonicalizeLibraryRoots(persisted.roots, false) : []
      } catch {
        this.roots = []
      }
    }

    const testRoot = process.env.TAPE_TEST_LIBRARY
    if (testRoot) this.roots = await canonicalizeLibraryRoots([...this.roots, testRoot], false)
    await this.persist()
    await this.configureWatcher()
  }

  async getSnapshot(): Promise<LibrarySnapshot> {
    if (!this.snapshot.scannedAt && this.roots.length) return this.rescan()
    this.snapshot = { ...this.snapshot, roots: this.libraryRoots() }
    return this.snapshot
  }

  async addRoots(paths: string[]): Promise<LibrarySnapshot> {
    this.roots = await canonicalizeLibraryRoots([...this.roots, ...paths], true)
    await this.persist()
    await this.configureWatcher()
    return this.rescan()
  }

  async removeRoot(rootId: string): Promise<LibrarySnapshot> {
    this.roots = this.roots.filter((root) => hash(normalizedIdentity(root)) !== rootId)
    this.catalog.removeRoot(rootId)
    await this.persist()
    await this.configureWatcher()
    return this.rescan()
  }

  async rescan(): Promise<LibrarySnapshot> {
    if (this.scanPromise) return this.scanPromise
    const controller = new AbortController()
    this.scanAbortController = controller
    this.scanPromise = this.performScan(controller.signal).finally(() => {
      if (this.scanAbortController === controller) this.scanAbortController = null
      this.scanPromise = null
    })
    return this.scanPromise
  }

  async cancelScan(): Promise<LibrarySnapshot> {
    this.scanAbortController?.abort()
    return this.scanPromise ?? this.snapshot
  }

  mediaPath(trackId: string): string | undefined {
    return this.mediaSources.get(trackId)?.filePath
  }

  mediaSource(trackId: string): MediaSource | undefined {
    return this.mediaSources.get(trackId)
  }

  async repairTrack(trackId: string, selectedPath: string): Promise<LibrarySnapshot> {
    const record = this.catalog.media(trackId)
    if (!record || record.status !== 'missing') throw new Error('This track is not currently missing.')
    const repairedPath = await realpath(resolve(selectedPath))
    if (!AUDIO_EXTENSIONS.has(extname(repairedPath).toLocaleLowerCase())) throw new Error('The selected file is not a supported audio format.')
    const fingerprint = await fingerprintMediaFile(repairedPath)
    if (fingerprint.fingerprint !== record.fingerprint) throw new Error('That file does not match the missing track. Choose the moved original file.')
    const isCovered = this.roots.some((root) => {
      const child = relative(root, repairedPath)
      return child === '' || (!child.startsWith('..') && !isAbsolute(child))
    })
    if (!isCovered) this.roots = await canonicalizeLibraryRoots([...this.roots, dirname(repairedPath)], true)
    await this.persist()
    await this.configureWatcher()
    return this.rescan()
  }

  async forgetMissingTrack(trackId: string): Promise<LibrarySnapshot> {
    if (!this.catalog.removeMissing(trackId)) throw new Error('Only missing tracks can be forgotten.')
    return this.rescan()
  }

  async resolveGrouping(groupId: string, resolution: GroupingResolution): Promise<LibrarySnapshot> {
    this.catalog.saveGroupingOverride(groupId, resolution)
    return this.rescan()
  }

  mixtapes(): PersistedMixtapeRecord[] {
    return this.catalog.mixtapes()
  }

  saveMixtape(record: PersistedMixtapeRecord): void {
    this.catalog.saveMixtape(record)
  }

  deleteMixtape(tapeId: string): void {
    this.catalog.deleteMixtape(tapeId)
  }

  async updateAlbumAppearance(albumId: string, input: AlbumAppearanceInput): Promise<LibrarySnapshot> {
    const album = this.snapshot.albums.find((candidate) => candidate.id === albumId)
    if (!album) throw new Error('Album is not in the current library.')
    const existing = this.catalog.albumAppearance(albumId)
    this.catalog.saveAlbumAppearance(albumId, { ...input, customImageFile: existing?.customImageFile })
    this.snapshot = this.withAppearances(this.snapshot)
    this.onChanged(this.snapshot)
    return this.snapshot
  }

  async setAlbumAppearanceImage(albumId: string, sourcePath: string): Promise<LibrarySnapshot> {
    const album = this.snapshot.albums.find((candidate) => candidate.id === albumId)
    if (!album) throw new Error('Album is not in the current library.')
    const extension = extname(sourcePath).toLocaleLowerCase()
    if (!['.jpg', '.jpeg', '.png', '.webp'].includes(extension)) throw new Error('Choose a JPEG, PNG, or WebP image.')
    const sourceStat = await stat(sourcePath)
    if (sourceStat.size > 20 * 1024 * 1024) throw new Error('The selected image is larger than 20 MB.')
    const directory = join(this.userDataPath, 'appearance-cache')
    await mkdir(directory, { recursive: true })
    const fileName = `${albumId}${extension}`
    await copyFile(sourcePath, join(directory, fileName))
    const existing = this.catalog.albumAppearance(albumId)
    const base: AlbumAppearanceInput = existing ?? {
      presetId: 'custom', primaryColor: album.palette[0], secondaryColor: album.palette[1], paperColor: album.palette[2],
      imageMode: 'behind-text', typography: 'editorial', wear: 0
    }
    this.catalog.saveAlbumAppearance(albumId, { ...base, presetId: 'custom', imageMode: 'behind-text', customImageFile: fileName })
    this.snapshot = this.withAppearances(this.snapshot)
    this.onChanged(this.snapshot)
    return this.snapshot
  }

  appearanceImagePath(albumId: string): string | undefined {
    const fileName = this.catalog.albumAppearance(albumId)?.customImageFile
    return fileName ? join(this.userDataPath, 'appearance-cache', basename(fileName)) : undefined
  }

  close(): void {
    this.scanAbortController?.abort()
    if (this.watchTimer) clearTimeout(this.watchTimer)
    this.watchTimer = null
    void this.watcher?.close()
    this.watcher = null
    this.catalog.close()
  }

  private libraryRoots(): LibraryRoot[] {
    return this.roots.map((root) => ({
      id: hash(normalizedIdentity(root)),
      path: root,
      name: basename(root) || root
    }))
  }

  private publishScanProgress(progress: LibraryScanProgress, force = false): void {
    const now = Date.now()
    if (!force && now - this.lastProgressBroadcast < 80) return
    this.lastProgressBroadcast = now
    this.snapshot = { ...this.snapshot, scanProgress: progress }
    this.onChanged(this.snapshot)
  }

  private async reuseTrack(filePath: string, rootId: string): Promise<ParsedTrack | undefined> {
    const pathKey = normalizedIdentity(filePath)
    const existing = this.catalog.mediaByPath(pathKey)
    if (!existing) return undefined
    const fileStat = await stat(filePath)
    if (existing.sizeBytes !== fileStat.size || Math.abs(existing.mtimeMs - fileStat.mtimeMs) > 1) return undefined
    try {
      const metadata = JSON.parse(existing.metadataJson) as PersistedTrackMetadata
      if (!metadata.track) return undefined
      return {
        track: metadata.track,
        filePath,
        pathKey,
        rootId,
        fingerprint: existing.fingerprint,
        sizeBytes: existing.sizeBytes,
        mtimeMs: existing.mtimeMs,
        artworkUrl: metadata.artworkUrl,
        year: metadata.year,
        releaseKey: metadata.releaseKey,
        releaseFolder: metadata.releaseFolder ?? normalizedIdentity(dirname(filePath))
      }
    } catch {
      return undefined
    }
  }

  private async performScan(signal: AbortSignal): Promise<LibrarySnapshot> {
    const previous = this.snapshot
    this.snapshot = { ...this.snapshot, roots: this.libraryRoots(), scanning: true, scanProgress: { phase: 'discovering', completed: 0 } }
    this.onChanged(this.snapshot)

    const issues: LibraryIssue[] = []
    const artworkCache = new Map<string, string | undefined>()
    const parsedTracks: ParsedTrack[] = []
    const nextMediaSources = new Map<string, MediaSource>()

    try {
      const discovered: Array<{ root: string; rootId: string; files: string[] }> = []
      let discoveredCount = 0
      for (const root of this.roots) {
        throwIfScanCanceled(signal)
        const rootId = hash(normalizedIdentity(root))
        try {
          const files = await collectAudioFiles(root, signal, (count) => {
            this.publishScanProgress({ phase: 'discovering', completed: discoveredCount + count })
          })
          discovered.push({ root, rootId, files })
          discoveredCount += files.length
          this.publishScanProgress({ phase: 'discovering', completed: discoveredCount }, true)
        } catch (error) {
          if (error instanceof ScanCancelledError) throw error
          issues.push({ path: root, message: error instanceof Error ? error.message : 'Folder could not be read' })
        }
      }

      let parsedCount = 0
      this.publishScanProgress({ phase: 'metadata', completed: 0, total: discoveredCount }, true)
      for (const { root, rootId, files } of discovered) {
        throwIfScanCanceled(signal)
        const results = await parseFiles(files, rootId, artworkCache, signal, (filePath, candidateRootId) => this.reuseTrack(filePath, candidateRootId), () => {
          parsedCount += 1
          this.publishScanProgress({ phase: 'metadata', completed: parsedCount, total: discoveredCount })
        })
        results.forEach((result, index) => {
          const filePath = files[index] ?? root
          if (result.status === 'fulfilled') parsedTracks.push(result.value)
          else issues.push({ path: filePath, message: result.reason instanceof Error ? result.reason.message : 'Metadata could not be read' })
        })
      }
      throwIfScanCanceled(signal)
      this.publishScanProgress({ phase: 'reconciling', completed: 0, total: parsedTracks.length }, true)

      const catalogCandidates: CatalogCandidate[] = parsedTracks.map((parsed) => ({
      preferredId: hash(parsed.pathKey),
      fingerprint: parsed.fingerprint,
      pathKey: parsed.pathKey,
      filePath: parsed.filePath,
      rootId: parsed.rootId,
      sizeBytes: parsed.sizeBytes,
      mtimeMs: parsed.mtimeMs,
        metadataJson: JSON.stringify({ track: parsed.track, year: parsed.year, releaseKey: parsed.releaseKey, releaseFolder: parsed.releaseFolder, artworkUrl: parsed.artworkUrl } satisfies PersistedTrackMetadata)
      }))
      const parsedByPath = new Map(parsedTracks.map((parsed) => [parsed.pathKey, parsed]))
      const identities = this.catalog.reconcile(catalogCandidates, new Set(this.libraryRoots().map((root) => root.id)))
      const reconciledTracks: ParsedTrack[] = identities.flatMap<ParsedTrack>((identity): ParsedTrack[] => {
      const parsed = parsedByPath.get(identity.pathKey)
      if (identity.status === 'available' && parsed) {
        const metadata = JSON.parse(identity.metadataJson) as PersistedTrackMetadata
        const track: LibraryTrack = {
          ...metadata.track,
          id: identity.id,
          available: true,
          lastKnownPath: identity.filePath,
          missingSince: undefined
        }
        nextMediaSources.set(identity.id, { filePath: identity.filePath, playbackMode: track.playbackMode })
        return [{ ...parsed, releaseKey: metadata.releaseKey, releaseFolder: metadata.releaseFolder ?? parsed.releaseFolder, track }]
      }
      try {
        const metadata = JSON.parse(identity.metadataJson) as PersistedTrackMetadata
        return [{
          track: {
            ...metadata.track,
            id: identity.id,
            available: false,
            lastKnownPath: identity.filePath,
            missingSince: identity.missingSince
          },
          filePath: identity.filePath,
          pathKey: identity.pathKey,
          rootId: identity.rootId,
          fingerprint: identity.fingerprint,
          sizeBytes: identity.sizeBytes,
          mtimeMs: identity.mtimeMs,
          year: metadata.year,
          releaseKey: metadata.releaseKey,
          releaseFolder: metadata.releaseFolder ?? normalizedIdentity(dirname(identity.filePath))
        }]
      } catch {
        issues.push({ path: identity.filePath, message: 'Stored metadata could not be restored for a missing track.' })
        return []
      }
      })

      throwIfScanCanceled(signal)
      const grouped = groupAlbums(reconciledTracks, this.catalog.groupingOverrides())
      this.mediaSources.clear()
      nextMediaSources.forEach((source, id) => this.mediaSources.set(id, source))
      this.snapshot = this.withAppearances({
      roots: this.libraryRoots(),
      albums: grouped.albums,
      issues,
      groupingIssues: grouped.groupingIssues,
      scanning: false,
        scannedAt: new Date().toISOString()
      })
      this.onChanged(this.snapshot)
      return this.snapshot
    } catch (error) {
      if (error instanceof ScanCancelledError) {
        this.snapshot = { ...previous, roots: this.libraryRoots(), scanning: false, scanProgress: undefined }
        this.onChanged(this.snapshot)
        return this.snapshot
      }
      this.snapshot = { ...this.snapshot, scanning: false, scanProgress: undefined }
      this.onChanged(this.snapshot)
      throw error
    }
  }

  private withAppearances(snapshot: LibrarySnapshot): LibrarySnapshot {
    return {
      ...snapshot,
      albums: snapshot.albums.map((album) => {
        const appearance = this.catalog.albumAppearance(album.id)
        return appearance ? {
          ...album,
          appearance: {
            ...appearance,
            customImageUrl: appearance.customImageFile ? `tape-art://custom/${encodeURIComponent(album.id)}` : undefined
          }
        } : album
      })
    }
  }

  private async persist(): Promise<void> {
    this.catalog.replaceRoots(this.libraryRoots())
  }

  private async configureWatcher(): Promise<void> {
    await this.watcher?.close()
    this.watcher = null
    if (!this.roots.length) return

    this.watcher = chokidar.watch(this.roots, {
      ignoreInitial: true,
      awaitWriteFinish: { stabilityThreshold: 800, pollInterval: 100 }
    })
    this.watcher.on('all', () => {
      if (this.watchTimer) clearTimeout(this.watchTimer)
      this.watchTimer = setTimeout(() => void this.rescan(), 900)
    })
  }
}
