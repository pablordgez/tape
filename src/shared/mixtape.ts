export type MixtapeProfileId = 'C46' | 'C60' | 'C74' | 'C90' | 'C100' | 'C110' | 'C120'
export type MixtapeSide = 'A' | 'B'
export type ArtworkSurface = 'jcard' | 'case-front' | 'label-a' | 'label-b'

export interface MixtapeTrackRef {
  trackId: string
  title: string
  artist: string
  durationMs: number
}

interface ArtworkLayerBase {
  id: string
  name: string
  opacity: number
  visible: boolean
  surface?: ArtworkSurface
}

export interface ArtworkStrokeLayer extends ArtworkLayerBase {
  kind: 'stroke'
  tool: 'brush' | 'marker' | 'eraser'
  color: string
  size: number
  points: number[]
}

export interface ArtworkTextLayer extends ArtworkLayerBase {
  kind: 'text'
  text: string
  color: string
  fontSize: number
  x: number
  y: number
  rotation: number
}

export interface ArtworkImageLayer extends ArtworkLayerBase {
  kind: 'image'
  dataUrl: string
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export interface ArtworkPaperLayer extends ArtworkLayerBase {
  kind: 'paper'
  color: string
  pattern: 'plain' | 'lined' | 'grid' | 'kraft'
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export interface ArtworkStickerLayer extends ArtworkLayerBase {
  kind: 'sticker'
  dataUrl: string
  shape: 'die-cut' | 'round' | 'square'
  borderColor: string
  borderWidth: number
  x: number
  y: number
  width: number
  height: number
  rotation: number
}

export type ArtworkLayer = ArtworkStrokeLayer | ArtworkTextLayer | ArtworkImageLayer | ArtworkPaperLayer | ArtworkStickerLayer

export interface ArtworkDocument {
  version: 1 | 2
  background: string
  transparent?: boolean
  layers: ArtworkLayer[]
}

export interface Mixtape {
  id: string
  title: string
  profileId: MixtapeProfileId
  sides: Record<MixtapeSide, MixtapeTrackRef[]>
  artwork: ArtworkDocument
  sourceAlbumId: string | null
  createdAt: string
  updatedAt: string
}

export interface MixtapeHistory {
  past: Array<Mixtape['sides']>
  future: Array<Mixtape['sides']>
}

export interface PersistedMixtapeRecord {
  tape: Mixtape
  history: MixtapeHistory
}
