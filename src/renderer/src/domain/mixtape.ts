import { MINUTE_MS, STANDARD_TAPES, type TapeProfile, type TapeSideLabel } from './cassette'
import type { ArtworkDocument, Mixtape, MixtapeTrackRef } from '../../../shared/mixtape'
export type { ArtworkDocument, ArtworkImageLayer, ArtworkLayer, ArtworkPaperLayer, ArtworkStickerLayer, ArtworkStrokeLayer, ArtworkSurface, ArtworkTextLayer, Mixtape, MixtapeTrackRef } from '../../../shared/mixtape'

export const DEFAULT_ARTWORK: ArtworkDocument = {
  version: 2,
  background: '#d8cdb5',
  layers: []
}

export const DEFAULT_CRAFT_ARTWORK: ArtworkDocument = {
  version: 2,
  background: '#ffffff',
  transparent: true,
  layers: []
}

export function profileFor(profileId: TapeProfile['id']): TapeProfile {
  return STANDARD_TAPES.find((profile) => profile.id === profileId) ?? STANDARD_TAPES[3]!
}

export function sideDuration(tracks: readonly MixtapeTrackRef[]): number {
  return tracks.reduce((total, track) => total + track.durationMs, 0)
}

export function sideCapacity(profileId: TapeProfile['id']): number {
  return profileFor(profileId).minutesPerSide * MINUTE_MS
}

export function canAppendTrack(tape: Mixtape, side: TapeSideLabel, track: MixtapeTrackRef): boolean {
  return sideDuration(tape.sides[side]) + track.durationMs <= sideCapacity(tape.profileId)
}

export function reflowMixtapeTracks(tracks: readonly MixtapeTrackRef[], profileId: TapeProfile['id']): Record<TapeSideLabel, MixtapeTrackRef[]> | null {
  const capacity = sideCapacity(profileId)
  const total = sideDuration(tracks)
  let sideAUsed = 0
  let bestIndex = -1
  let bestImbalance = Number.POSITIVE_INFINITY
  for (let index = 0; index <= tracks.length; index += 1) {
    const sideBUsed = total - sideAUsed
    if (sideAUsed <= capacity && sideBUsed <= capacity) {
      const imbalance = Math.abs(sideAUsed - sideBUsed)
      if (imbalance < bestImbalance) {
        bestIndex = index
        bestImbalance = imbalance
      }
    }
    const next = tracks[index]
    if (next) sideAUsed += next.durationMs
  }
  return bestIndex < 0 ? null : { A: [...tracks.slice(0, bestIndex)], B: [...tracks.slice(bestIndex)] }
}

export function cloneArtwork(document: ArtworkDocument): ArtworkDocument {
  return {
    ...document,
    layers: document.layers.map((layer) => ({
      ...layer,
      ...(layer.kind === 'stroke' ? { points: [...layer.points] } : {})
    }))
  }
}
