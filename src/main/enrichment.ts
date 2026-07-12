import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import type {
  AlbumArtworkProvenance,
  ArtworkCandidate,
  ArtworkSearchResult,
  EnrichmentSettings,
  EnrichmentCacheInfo,
  LibraryAlbum,
  LibrarySnapshot
} from '../shared/library'

const MUSICBRAINZ_ROOT = 'https://musicbrainz.org/ws/2'
const COVER_ART_ROOT = 'https://coverartarchive.org'
const USER_AGENT = 'Tape/0.1.0 (https://github.com/tape-player/tape)'
const SEARCH_CACHE_MS = 24 * 60 * 60 * 1000
const MAX_PREVIEW_BYTES = 2 * 1024 * 1024
const MAX_ARTWORK_BYTES = 20 * 1024 * 1024
const ARTWORK_CACHE_QUOTA_BYTES = 512 * 1024 * 1024
const MAX_SEARCH_CACHE_ENTRIES = 100
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

type Fetcher = (url: string, init?: RequestInit) => Promise<Response>

interface MusicBrainzReleaseGroup {
  id?: string
  title?: string
  score?: number
  'first-release-date'?: string
  'primary-type'?: string
  'artist-credit'?: Array<{ name?: string; artist?: { name?: string } }>
}

interface MusicBrainzSearchResponse {
  'release-groups'?: MusicBrainzReleaseGroup[]
}

interface CoverArtImage {
  id?: string | number
  front?: boolean
  approved?: boolean
  image?: string
  thumbnails?: Record<string, string>
}

interface CoverArtResponse {
  release?: string
  images?: CoverArtImage[]
}

interface CandidateInternal {
  candidate: ArtworkCandidate
  imageUrl: string
}

interface ApprovedArtwork {
  fileName: string
  provenance: AlbumArtworkProvenance
}

interface PersistedEnrichment {
  enabled: boolean
  approved: Record<string, ApprovedArtwork>
}

interface SearchCacheEntry {
  expiresAt: number
  result: ArtworkSearchResult
  internals: CandidateInternal[]
}

export function isAllowedProviderUrl(url: URL): boolean {
  return url.protocol === 'https:' && (
    url.hostname === 'musicbrainz.org'
    || url.hostname === 'coverartarchive.org'
    || url.hostname === 'archive.org'
    || url.hostname.endsWith('.archive.org')
  )
}

function escapeLucene(value: string): string {
  return value.replace(/([+\-!(){}[\]^"~*?:\\/]|&&|\|\|)/g, '\\$1')
}

function imageExtension(contentType: string): 'jpg' | 'png' | 'webp' {
  if (contentType.includes('png')) return 'png'
  if (contentType.includes('webp')) return 'webp'
  return 'jpg'
}

function confidence(score: number): ArtworkCandidate['confidence'] {
  if (score >= 90) return 'high'
  if (score >= 70) return 'medium'
  return 'low'
}

export class EnrichmentService {
  private enabled = false
  private approved: Record<string, ApprovedArtwork> = {}
  private readonly candidateLookup = new Map<string, CandidateInternal>()
  private readonly searchCache = new Map<string, SearchCacheEntry>()
  private lastMusicBrainzRequestAt = 0

  constructor(
    private readonly userDataPath: string,
    private readonly fetcher: Fetcher,
    private readonly now: () => number = Date.now
  ) {}

  private get statePath(): string {
    return join(this.userDataPath, 'enrichment.json')
  }

  private get artworkDirectory(): string {
    return join(this.userDataPath, 'artwork-cache')
  }

  async initialize(): Promise<void> {
    try {
      const persisted = JSON.parse(await readFile(this.statePath, 'utf8')) as PersistedEnrichment
      this.enabled = persisted.enabled === true
      this.approved = Object.fromEntries(Object.entries(persisted.approved ?? {}).filter(([, item]) => (
        item && basename(item.fileName) === item.fileName && item.provenance?.provider === 'cover-art-archive'
      )))
    } catch {
      this.enabled = false
      this.approved = {}
    }
  }

  settings(): EnrichmentSettings {
    return { enabled: this.enabled }
  }

  async setEnabled(enabled: boolean): Promise<EnrichmentSettings> {
    this.enabled = enabled
    await this.persist()
    return this.settings()
  }

  async cacheInfo(): Promise<EnrichmentCacheInfo> {
    let bytes = 0
    try {
      for (const name of await readdir(this.artworkDirectory)) bytes += (await stat(join(this.artworkDirectory, name))).size
    } catch { /* No cache directory yet. */ }
    return { bytes, approvedArtworkCount: Object.keys(this.approved).length, searchEntryCount: this.searchCache.size, quotaBytes: ARTWORK_CACHE_QUOTA_BYTES }
  }

  async clearCache(): Promise<EnrichmentCacheInfo> {
    await rm(this.artworkDirectory, { recursive: true, force: true })
    this.approved = {}
    this.searchCache.clear()
    this.candidateLookup.clear()
    await this.persist()
    return this.cacheInfo()
  }

  decorate(snapshot: LibrarySnapshot): LibrarySnapshot {
    return {
      ...snapshot,
      albums: snapshot.albums.map((album) => {
        const override = this.approved[album.id]
        return override ? {
          ...album,
          artworkUrl: `tape-art://album/${encodeURIComponent(album.id)}`,
          artworkProvenance: override.provenance
        } : album
      })
    }
  }

  artworkPath(albumId: string): string | undefined {
    const approved = this.approved[albumId]
    return approved ? join(this.artworkDirectory, approved.fileName) : undefined
  }

  async restoreLocalArtwork(albumId: string): Promise<void> {
    const approved = this.approved[albumId]
    if (!approved) return
    await rm(join(this.artworkDirectory, approved.fileName), { force: true })
    delete this.approved[albumId]
    await this.persist()
  }

  async search(album: Pick<LibraryAlbum, 'id' | 'title' | 'artist'>): Promise<ArtworkSearchResult> {
    if (!this.enabled) throw new Error('Artwork enrichment is disabled. Enable it in Settings before searching.')
    const query = `releasegroup:"${escapeLucene(album.title)}" AND artist:"${escapeLucene(album.artist)}"`
    const cacheKey = createHash('sha1').update(query).digest('hex')
    const cached = this.searchCache.get(cacheKey)
    if (cached && cached.expiresAt > this.now()) {
      cached.internals.forEach((internal) => this.candidateLookup.set(internal.candidate.id, internal))
      return { ...cached.result, fromCache: true }
    }

    await this.throttleMusicBrainz()
    const searchUrl = `${MUSICBRAINZ_ROOT}/release-group/?query=${encodeURIComponent(query)}&fmt=json&limit=8`
    const response = await this.safeFetch(searchUrl, { headers: { Accept: 'application/json', 'User-Agent': USER_AGENT } })
    if (!response.ok) throw new Error(`MusicBrainz search failed with HTTP ${response.status}. Try again later.`)
    const payload = await response.json() as MusicBrainzSearchResponse
    const groups = (payload['release-groups'] ?? []).filter((group) => group.id && UUID.test(group.id)).slice(0, 8)
    const internals: CandidateInternal[] = []
    let hadTransientProviderFailure = false

    for (const group of groups) {
      const groupId = group.id!
      const coverResponse = await this.safeFetch(`${COVER_ART_ROOT}/release-group/${groupId}`, {
        headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }
      })
      if (coverResponse.status === 404) continue
      if (!coverResponse.ok) {
        hadTransientProviderFailure = true
        continue
      }
      const coverPayload = await coverResponse.json() as CoverArtResponse
      const image = (coverPayload.images ?? []).find((item) => item.front && item.approved !== false && item.image)
      const previewUrl = image?.thumbnails?.['500'] ?? image?.thumbnails?.large ?? image?.thumbnails?.['250']
      if (!image?.image || !previewUrl || !this.validImageUrl(image.image) || !this.validImageUrl(previewUrl)) continue
      const previewResponse = await this.safeFetch(previewUrl, { headers: { 'User-Agent': USER_AGENT } })
      if (!previewResponse.ok) {
        hadTransientProviderFailure = true
        continue
      }
      const previewBytes = new Uint8Array(await previewResponse.arrayBuffer())
      if (previewBytes.byteLength > MAX_PREVIEW_BYTES) continue
      const previewType = previewResponse.headers.get('content-type') ?? 'image/jpeg'
      if (!previewType.startsWith('image/')) continue
      const releaseId = coverPayload.release?.split('/').at(-1)
      const score = Math.max(0, Math.min(100, group.score ?? 0))
      const id = randomUUID()
      const artist = group['artist-credit']?.map((credit) => credit.name ?? credit.artist?.name).filter(Boolean).join(', ') || album.artist
      const candidate: ArtworkCandidate = {
        id,
        title: group.title ?? album.title,
        artist,
        firstReleaseDate: group['first-release-date'],
        primaryType: group['primary-type'],
        score,
        confidence: confidence(score),
        previewDataUrl: `data:${previewType};base64,${Buffer.from(previewBytes).toString('base64')}`,
        releaseGroupId: groupId,
        releaseId: releaseId && UUID.test(releaseId) ? releaseId : undefined,
        imageId: String(image.id ?? ''),
        sourceUrl: `https://musicbrainz.org/release-group/${groupId}`
      }
      const internal = { candidate, imageUrl: image.image }
      internals.push(internal)
      this.candidateLookup.set(id, internal)
      if (internals.length >= 6) break
    }

    const result = { query, candidates: internals.map((internal) => internal.candidate), fromCache: false }
    // Do not turn a temporary provider outage into a 24-hour empty result.
    if (internals.length || !hadTransientProviderFailure) {
      this.searchCache.set(cacheKey, { expiresAt: this.now() + SEARCH_CACHE_MS, result, internals })
      while (this.searchCache.size > MAX_SEARCH_CACHE_ENTRIES) this.searchCache.delete(this.searchCache.keys().next().value!)
    }
    return result
  }

  async approve(albumId: string, candidateId: string): Promise<AlbumArtworkProvenance> {
    if (!this.enabled) throw new Error('Artwork enrichment is disabled.')
    const internal = this.candidateLookup.get(candidateId)
    if (!internal) throw new Error('This artwork candidate is no longer available. Search again before approving it.')
    const response = await this.safeFetch(internal.imageUrl, { headers: { 'User-Agent': USER_AGENT } })
    if (!response.ok) throw new Error(`Cover Art Archive download failed with HTTP ${response.status}.`)
    const bytes = new Uint8Array(await response.arrayBuffer())
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_ARTWORK_BYTES) throw new Error('The selected artwork exceeds Tape’s 20 MB safety limit.')
    const contentType = response.headers.get('content-type') ?? 'image/jpeg'
    if (!['image/jpeg', 'image/png', 'image/webp'].some((type) => contentType.includes(type))) throw new Error('The selected artwork is not a supported image type.')
    const cache = await this.cacheInfo()
    if (cache.bytes + bytes.byteLength > ARTWORK_CACHE_QUOTA_BYTES) throw new Error('The downloaded-artwork cache is full. Clear it in Settings before approving more artwork.')
    await mkdir(this.artworkDirectory, { recursive: true })
    const extension = imageExtension(contentType)
    const fileName = `${albumId}-${internal.candidate.imageId}.${extension}`
    const finalPath = join(this.artworkDirectory, fileName)
    const temporaryPath = `${finalPath}.part`
    await writeFile(temporaryPath, bytes)
    await rm(finalPath, { force: true })
    await rename(temporaryPath, finalPath)
    const provenance: AlbumArtworkProvenance = {
      provider: 'cover-art-archive',
      releaseGroupId: internal.candidate.releaseGroupId,
      releaseId: internal.candidate.releaseId,
      imageId: internal.candidate.imageId,
      sourceUrl: internal.candidate.sourceUrl,
      approvedAt: new Date(this.now()).toISOString()
    }
    this.approved[albumId] = { fileName, provenance }
    await this.persist()
    return provenance
  }

  private validImageUrl(value: string): boolean {
    try {
      return isAllowedProviderUrl(new URL(value.replace(/^http:/, 'https:')))
    } catch {
      return false
    }
  }

  private async safeFetch(input: string, init: RequestInit = {}): Promise<Response> {
    let url = new URL(input.replace(/^http:/, 'https:'))
    for (let redirects = 0; redirects <= 5; redirects += 1) {
      if (!isAllowedProviderUrl(url)) throw new Error(`Provider redirected to a disallowed host: ${url.hostname}`)
      const response = await this.fetcher(url.href, { ...init, redirect: 'manual' })
      if (![301, 302, 303, 307, 308].includes(response.status)) return response
      const location = response.headers.get('location')
      if (!location) throw new Error('Provider returned an invalid redirect.')
      url = new URL(location, url)
    }
    throw new Error('Provider returned too many redirects.')
  }

  private async throttleMusicBrainz(): Promise<void> {
    const waitMs = Math.max(0, 1_100 - (this.now() - this.lastMusicBrainzRequestAt))
    if (this.lastMusicBrainzRequestAt && waitMs) await new Promise((resolve) => setTimeout(resolve, waitMs))
    this.lastMusicBrainzRequestAt = this.now()
  }

  private async persist(): Promise<void> {
    await mkdir(this.userDataPath, { recursive: true })
    await writeFile(this.statePath, JSON.stringify({ enabled: this.enabled, approved: this.approved } satisfies PersistedEnrichment, null, 2), 'utf8')
  }
}
