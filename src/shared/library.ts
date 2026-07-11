export interface LibraryTrack {
  id: string
  title: string
  artist: string
  album: string
  albumArtist: string
  durationMs: number
  trackNumber: number
  discNumber: number
  format: string
  codec?: string
  sampleRate?: number
  bitDepth?: number
  bitrate?: number
  playbackMode: 'direct' | 'native'
  available: boolean
  lastKnownPath?: string
  missingSince?: string
}

export interface LibraryAlbum {
  id: string
  title: string
  artist: string
  year?: number
  edition?: string
  palette: readonly [string, string, string]
  catalog: string
  artworkUrl?: string
  artworkProvenance?: AlbumArtworkProvenance
  appearance?: AlbumAppearance
  tracks: LibraryTrack[]
}

export type AlbumImageMode = 'artwork' | 'fit' | 'behind-text' | 'full-bleed' | 'bordered' | 'none'
export type AlbumTypography = 'editorial' | 'mono'

export interface AlbumAppearanceInput {
  presetId: 'archive' | 'smoke' | 'signal' | 'custom'
  primaryColor: string
  secondaryColor: string
  paperColor: string
  imageMode: AlbumImageMode
  typography: AlbumTypography
  wear: number
  craft?: ArtworkDocument
}

export interface AlbumAppearance extends AlbumAppearanceInput {
  customImageUrl?: string
  updatedAt: string
}

export interface AlbumArtworkProvenance {
  provider: 'cover-art-archive'
  releaseGroupId: string
  releaseId?: string
  imageId: string
  sourceUrl: string
  approvedAt: string
}

export interface EnrichmentSettings {
  enabled: boolean
}

export interface EnrichmentCacheInfo {
  bytes: number
  approvedArtworkCount: number
  searchEntryCount: number
  quotaBytes: number
}

export interface ArtworkCandidate {
  id: string
  title: string
  artist: string
  firstReleaseDate?: string
  primaryType?: string
  score: number
  confidence: 'high' | 'medium' | 'low'
  previewDataUrl: string
  releaseGroupId: string
  releaseId?: string
  imageId: string
  sourceUrl: string
}

export interface ArtworkSearchResult {
  query: string
  candidates: ArtworkCandidate[]
  fromCache: boolean
}

export interface LibraryRoot {
  id: string
  path: string
  name: string
}

export interface LibraryIssue {
  path: string
  message: string
}

export type GroupingResolution = 'merge' | 'separate-by-folder'

export interface LibraryGroupingIssue {
  id: string
  albumTitle: string
  albumArtist: string
  folderNames: string[]
}

export interface LibraryScanProgress {
  phase: 'discovering' | 'metadata' | 'reconciling'
  completed: number
  total?: number
}

export interface LibrarySnapshot {
  roots: LibraryRoot[]
  albums: LibraryAlbum[]
  issues: LibraryIssue[]
  groupingIssues: LibraryGroupingIssue[]
  scanning: boolean
  scanProgress?: LibraryScanProgress
  scannedAt?: string
}
import type { ArtworkDocument } from './mixtape'
