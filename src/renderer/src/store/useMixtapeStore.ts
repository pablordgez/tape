import { create } from 'zustand'
import type { TapeSideLabel } from '../domain/cassette'
import {
  canAppendTrack,
  cloneArtwork,
  DEFAULT_ARTWORK,
  type ArtworkDocument,
  type Mixtape,
  type MixtapeTrackRef,
  sideCapacity,
  sideDuration
} from '../domain/mixtape'
import { reflowMixtapeTracks } from '../domain/mixtape'

interface MixtapeState {
  tapes: Mixtape[]
  activeTapeId: string | null
  persistenceReady: boolean
  trackHistory: Record<string, { past: Mixtape['sides'][]; future: Mixtape['sides'][] }>
  hydrateMixtapes: (tapes: Mixtape[], trackHistory: MixtapeState['trackHistory']) => void
  createTape: (title?: string) => string
  deleteTape: (tapeId: string) => void
  setActiveTape: (tapeId: string) => void
  renameTape: (tapeId: string, title: string) => void
  setProfile: (tapeId: string, profileId: Mixtape['profileId']) => void
  setSourceAlbum: (tapeId: string, albumId: string | null) => void
  appendTrack: (tapeId: string, side: TapeSideLabel, track: MixtapeTrackRef) => boolean
  appendTracksReflow: (tapeId: string, tracks: MixtapeTrackRef[]) => boolean
  insertTrack: (tapeId: string, side: TapeSideLabel, index: number, track: MixtapeTrackRef) => boolean
  removeTrack: (tapeId: string, side: TapeSideLabel, index: number) => void
  moveTrack: (tapeId: string, side: TapeSideLabel, index: number, direction: -1 | 1) => void
  moveTrackToSide: (tapeId: string, fromSide: TapeSideLabel, index: number, toSide: TapeSideLabel) => boolean
  moveTrackAt: (tapeId: string, fromSide: TapeSideLabel, fromIndex: number, toSide: TapeSideLabel, toIndex: number) => boolean
  undoTracks: (tapeId: string) => void
  redoTracks: (tapeId: string) => void
  clearTracks: (tapeId: string) => void
  reflowTracks: (tapeId: string) => boolean
  setArtwork: (tapeId: string, artwork: ArtworkDocument) => void
}

const makeId = (): string => globalThis.crypto?.randomUUID?.() ?? `mix-${Date.now()}-${Math.random().toString(16).slice(2)}`
const touched = (): string => new Date().toISOString()

function updateTape(tapes: Mixtape[], tapeId: string, update: (tape: Mixtape) => Mixtape): Mixtape[] {
  return tapes.map((tape) => tape.id === tapeId ? update(tape) : tape)
}

const cloneSides = (sides: Mixtape['sides']): Mixtape['sides'] => ({ A: [...sides.A], B: [...sides.B] })
const recordArrangement = (history: MixtapeState['trackHistory'], tape: Mixtape): MixtapeState['trackHistory'] => {
  const entry = history[tape.id] ?? { past: [], future: [] }
  return { ...history, [tape.id]: { past: [...entry.past, cloneSides(tape.sides)].slice(-50), future: [] } }
}

export const useMixtapeStore = create<MixtapeState>()(
    (set, get) => ({
      tapes: [],
      activeTapeId: null,
      persistenceReady: false,
      trackHistory: {},
      hydrateMixtapes: (tapes, trackHistory) => set((state) => ({
        tapes,
        trackHistory,
        persistenceReady: true,
        activeTapeId: tapes.some((tape) => tape.id === state.activeTapeId) ? state.activeTapeId : tapes[0]?.id ?? null
      })),
      createTape: (title = 'Untitled mix') => {
        const id = makeId()
        const now = touched()
        const tape: Mixtape = {
          id,
          title,
          profileId: 'C90',
          sides: { A: [], B: [] },
          artwork: cloneArtwork(DEFAULT_ARTWORK),
          sourceAlbumId: null,
          createdAt: now,
          updatedAt: now
        }
        set((state) => ({ tapes: [...state.tapes, tape], activeTapeId: id, trackHistory: { ...state.trackHistory, [id]: { past: [], future: [] } } }))
        return id
      },
      deleteTape: (tapeId) => set((state) => {
        const tapes = state.tapes.filter((tape) => tape.id !== tapeId)
        const trackHistory = { ...state.trackHistory }
        delete trackHistory[tapeId]
        return { tapes, trackHistory, activeTapeId: state.activeTapeId === tapeId ? tapes[0]?.id ?? null : state.activeTapeId }
      }),
      setActiveTape: (activeTapeId) => set({ activeTapeId }),
      renameTape: (tapeId, title) => set((state) => ({
        tapes: updateTape(state.tapes, tapeId, (tape) => ({ ...tape, title: title.trim() || 'Untitled mix', updatedAt: touched() }))
      })),
      setProfile: (tapeId, profileId) => set((state) => ({
        tapes: updateTape(state.tapes, tapeId, (tape) => ({ ...tape, profileId, updatedAt: touched() }))
      })),
      setSourceAlbum: (tapeId, sourceAlbumId) => set((state) => ({
        tapes: updateTape(state.tapes, tapeId, (tape) => ({ ...tape, sourceAlbumId, updatedAt: touched() }))
      })),
      appendTrack: (tapeId, side, track) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        return tape ? get().insertTrack(tapeId, side, tape.sides[side].length, track) : false
      },
      appendTracksReflow: (tapeId, tracks) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        if (!tape || !tracks.length) return false
        const sides = reflowMixtapeTracks([...tape.sides.A, ...tape.sides.B, ...tracks], tape.profileId)
        if (!sides) return false
        set((state) => ({ trackHistory: recordArrangement(state.trackHistory, tape), tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides, updatedAt: touched() })) }))
        return true
      },
      insertTrack: (tapeId, side, index, track) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        if (!tape || !canAppendTrack(tape, side, track)) return false
        set((state) => ({
          trackHistory: recordArrangement(state.trackHistory, tape),
          tapes: updateTape(state.tapes, tapeId, (current) => ({
            ...current,
            sides: { ...current.sides, [side]: [...current.sides[side].slice(0, Math.max(0, Math.min(index, current.sides[side].length))), track, ...current.sides[side].slice(Math.max(0, Math.min(index, current.sides[side].length)))] },
            updatedAt: touched()
          }))
        }))
        return true
      },
      removeTrack: (tapeId, side, index) => set((state) => {
        const tape = state.tapes.find((candidate) => candidate.id === tapeId)
        if (!tape?.sides[side][index]) return state
        return {
          trackHistory: recordArrangement(state.trackHistory, tape),
          tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides: { ...current.sides, [side]: current.sides[side].filter((_, itemIndex) => itemIndex !== index) }, updatedAt: touched() }))
        }
      }),
      moveTrack: (tapeId, side, index, direction) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        const target = index + direction
        if (!tape || target < 0 || target >= tape.sides[side].length) return
        get().moveTrackAt(tapeId, side, index, side, direction > 0 ? target + 1 : target)
      },
      moveTrackToSide: (tapeId, fromSide, index, toSide) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        return tape ? get().moveTrackAt(tapeId, fromSide, index, toSide, tape.sides[toSide].length) : false
      },
      moveTrackAt: (tapeId, fromSide, fromIndex, toSide, toIndex) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        const track = tape?.sides[fromSide][fromIndex]
        if (!tape || !track) return false
        if (fromSide !== toSide && sideDuration(tape.sides[toSide]) + track.durationMs > sideCapacity(tape.profileId)) return false
        set((state) => ({
          trackHistory: recordArrangement(state.trackHistory, tape),
          tapes: updateTape(state.tapes, tapeId, (current) => {
            const source = [...current.sides[fromSide]]
            const [moving] = source.splice(fromIndex, 1)
            if (!moving) return current
            const destination = fromSide === toSide ? source : [...current.sides[toSide]]
            const requestedIndex = fromSide === toSide && fromIndex < toIndex ? toIndex - 1 : toIndex
            const insertion = Math.max(0, Math.min(requestedIndex, destination.length))
            destination.splice(insertion, 0, moving)
            return {
              ...current,
              sides: fromSide === toSide
                ? { ...current.sides, [fromSide]: destination }
                : { ...current.sides, [fromSide]: source, [toSide]: destination },
              updatedAt: touched()
            }
          })
        }))
        return true
      },
      undoTracks: (tapeId) => set((state) => {
        const tape = state.tapes.find((candidate) => candidate.id === tapeId)
        const history = state.trackHistory[tapeId]
        const previous = history?.past.at(-1)
        if (!tape || !history || !previous) return state
        return {
          tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides: cloneSides(previous), updatedAt: touched() })),
          trackHistory: { ...state.trackHistory, [tapeId]: { past: history.past.slice(0, -1), future: [cloneSides(tape.sides), ...history.future].slice(0, 50) } }
        }
      }),
      redoTracks: (tapeId) => set((state) => {
        const tape = state.tapes.find((candidate) => candidate.id === tapeId)
        const history = state.trackHistory[tapeId]
        const next = history?.future[0]
        if (!tape || !history || !next) return state
        return {
          tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides: cloneSides(next), updatedAt: touched() })),
          trackHistory: { ...state.trackHistory, [tapeId]: { past: [...history.past, cloneSides(tape.sides)].slice(-50), future: history.future.slice(1) } }
        }
      }),
      clearTracks: (tapeId) => set((state) => {
        const tape = state.tapes.find((candidate) => candidate.id === tapeId)
        if (!tape || (!tape.sides.A.length && !tape.sides.B.length)) return state
        return { trackHistory: recordArrangement(state.trackHistory, tape), tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides: { A: [], B: [] }, updatedAt: touched() })) }
      }),
      reflowTracks: (tapeId) => {
        const tape = get().tapes.find((candidate) => candidate.id === tapeId)
        if (!tape) return false
        const sides = reflowMixtapeTracks([...tape.sides.A, ...tape.sides.B], tape.profileId)
        if (!sides) return false
        set((state) => ({ trackHistory: recordArrangement(state.trackHistory, tape), tapes: updateTape(state.tapes, tapeId, (current) => ({ ...current, sides, updatedAt: touched() })) }))
        return true
      },
      setArtwork: (tapeId, artwork) => set((state) => ({
        tapes: updateTape(state.tapes, tapeId, (tape) => ({ ...tape, artwork: cloneArtwork(artwork), updatedAt: touched() }))
      }))
    })
)
