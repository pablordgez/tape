export const MINUTE_MS = 60_000
export type TapeSideLabel = 'A' | 'B'

export interface TapeProfile {
  id: `C${number}`
  minutesPerSide: number
}

export interface TapeTrack {
  id: string
  title: string
  durationMs: number
}

export interface TapeSide {
  label: 'A' | 'B'
  tracks: TapeTrack[]
  usedMs: number
  capacityMs: number
}

export interface CassetteAllocation {
  profile: TapeProfile
  volume: number
  volumeCount: number
  sides: readonly [TapeSide, TapeSide]
}

export const STANDARD_TAPES: readonly TapeProfile[] = [
  { id: 'C46', minutesPerSide: 23 },
  { id: 'C60', minutesPerSide: 30 },
  { id: 'C74', minutesPerSide: 37 },
  { id: 'C90', minutesPerSide: 45 },
  { id: 'C100', minutesPerSide: 50 },
  { id: 'C110', minutesPerSide: 55 },
  { id: 'C120', minutesPerSide: 60 }
]

export class CassetteCapacityError extends Error {
  constructor(public readonly track: TapeTrack) {
    super(`“${track.title}” is longer than a standard cassette side.`)
    this.name = 'CassetteCapacityError'
  }
}

interface Split {
  index: number
  sideAUsedMs: number
  sideBUsedMs: number
}

function totalDuration(tracks: readonly TapeTrack[]): number {
  return tracks.reduce((total, track) => total + track.durationMs, 0)
}

function findBestSplit(tracks: readonly TapeTrack[], capacityMs: number): Split | null {
  const totalMs = totalDuration(tracks)
  let sideAUsedMs = 0
  let best: Split | null = null

  for (let index = 0; index <= tracks.length; index += 1) {
    const sideBUsedMs = totalMs - sideAUsedMs

    if (sideAUsedMs <= capacityMs && sideBUsedMs <= capacityMs) {
      const candidate = { index, sideAUsedMs, sideBUsedMs }
      const candidateImbalance = Math.abs(sideAUsedMs - sideBUsedMs)
      const bestImbalance = best
        ? Math.abs(best.sideAUsedMs - best.sideBUsedMs)
        : Number.POSITIVE_INFINITY

      if (candidateImbalance < bestImbalance || (candidateImbalance === bestImbalance && index > (best?.index ?? -1))) {
        best = candidate
      }
    }

    const nextTrack = tracks[index]
    if (nextTrack) sideAUsedMs += nextTrack.durationMs
  }

  return best
}

function smallestFittingProfile(
  tracks: readonly TapeTrack[],
  profiles: readonly TapeProfile[]
): { profile: TapeProfile; split: Split } | null {
  for (const profile of profiles) {
    const split = findBestSplit(tracks, profile.minutesPerSide * MINUTE_MS)
    if (split) return { profile, split }
  }

  return null
}

function makeAllocation(
  tracks: readonly TapeTrack[],
  profile: TapeProfile,
  split: Split,
  volume: number,
  volumeCount: number
): CassetteAllocation {
  const capacityMs = profile.minutesPerSide * MINUTE_MS

  return {
    profile,
    volume,
    volumeCount,
    sides: [
      {
        label: 'A',
        tracks: tracks.slice(0, split.index),
        usedMs: split.sideAUsedMs,
        capacityMs
      },
      {
        label: 'B',
        tracks: tracks.slice(split.index),
        usedMs: split.sideBUsedMs,
        capacityMs
      }
    ]
  }
}

export function allocateAlbum(
  tracks: readonly TapeTrack[],
  profiles: readonly TapeProfile[] = STANDARD_TAPES
): CassetteAllocation[] {
  if (tracks.length === 0) return []
  if (profiles.length === 0) throw new Error('At least one cassette profile is required.')

  const largestProfile = profiles.at(-1)
  if (!largestProfile) throw new Error('At least one cassette profile is required.')

  const largestSideMs = largestProfile.minutesPerSide * MINUTE_MS
  const incompatibleTrack = tracks.find((track) => track.durationMs > largestSideMs)
  if (incompatibleTrack) throw new CassetteCapacityError(incompatibleTrack)

  const singleTape = smallestFittingProfile(tracks, profiles)
  if (singleTape) return [makeAllocation(tracks, singleTape.profile, singleTape.split, 1, 1)]

  const chunks: TapeTrack[][] = []
  let start = 0

  while (start < tracks.length) {
    let bestEnd = start

    for (let end = start + 1; end <= tracks.length; end += 1) {
      if (findBestSplit(tracks.slice(start, end), largestSideMs)) bestEnd = end
    }

    if (bestEnd === start) {
      const track = tracks[start]
      if (!track) break
      throw new CassetteCapacityError(track)
    }

    chunks.push(tracks.slice(start, bestEnd))
    start = bestEnd
  }

  return chunks.map((chunk, index) => {
    const fit = smallestFittingProfile(chunk, profiles)
    if (!fit) throw new Error('Internal error: cassette chunk does not fit a standard profile.')
    return makeAllocation(chunk, fit.profile, fit.split, index + 1, chunks.length)
  })
}

export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return `${minutes}:${seconds.toString().padStart(2, '0')}`
}
