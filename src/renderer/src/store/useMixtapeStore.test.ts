import { beforeEach, describe, expect, it } from 'vitest'
import { MINUTE_MS } from '../domain/cassette'
import type { MixtapeTrackRef } from '../domain/mixtape'
import { useMixtapeStore } from './useMixtapeStore'

const reference = (trackId: string, minutes: number): MixtapeTrackRef => ({
  trackId,
  title: `Track ${trackId}`,
  artist: 'Test artist',
  durationMs: minutes * MINUTE_MS
})

describe('persisted mixtapes', () => {
  beforeEach(() => {
    localStorage.clear()
    useMixtapeStore.setState({ tapes: [], activeTapeId: null, trackHistory: {}, persistenceReady: true })
  })

  it('creates an editable blank tape and enforces whole-song side capacity', () => {
    const id = useMixtapeStore.getState().createTape('Night drive')
    useMixtapeStore.getState().setProfile(id, 'C46')

    expect(useMixtapeStore.getState().appendTrack(id, 'A', reference('one', 20))).toBe(true)
    expect(useMixtapeStore.getState().appendTrack(id, 'A', reference('too-long', 4))).toBe(false)
    expect(useMixtapeStore.getState().appendTrack(id, 'B', reference('two', 4))).toBe(true)

    expect(useMixtapeStore.getState().tapes[0]).toMatchObject({
      id,
      title: 'Night drive',
      profileId: 'C46',
      sides: { A: [{ trackId: 'one' }], B: [{ trackId: 'two' }] }
    })
  })

  it('keeps artwork as an editable layered document', () => {
    const id = useMixtapeStore.getState().createTape()
    const artwork = {
      version: 1 as const,
      background: '#ffffff',
      layers: [{
        id: 'stroke-1', kind: 'stroke' as const, name: 'Brush stroke', tool: 'brush' as const,
        color: '#111111', size: 8, points: [0, 0, 20, 20], opacity: 1, visible: true
      }]
    }

    useMixtapeStore.getState().setArtwork(id, artwork)
    artwork.layers[0]!.points.push(30, 30)

    expect(useMixtapeStore.getState().tapes[0]?.artwork.layers[0]).toMatchObject({ points: [0, 0, 20, 20] })
  })

  it('preserves version-two paper and image-sticker craft layers', () => {
    const id = useMixtapeStore.getState().createTape('Craft tape')
    useMixtapeStore.getState().setArtwork(id, {
      version: 2, background: '#ffffff', layers: [
        { id: 'paper-1', kind: 'paper', name: 'Lined paper', color: '#f2e9cf', pattern: 'lined', x: 20, y: 30, width: 400, height: 240, rotation: -2, opacity: 1, visible: true },
        { id: 'sticker-1', kind: 'sticker', name: 'Photo sticker', dataUrl: 'data:image/png;base64,AA==', shape: 'die-cut', borderColor: '#ffffff', borderWidth: 10, x: 500, y: 60, width: 240, height: 180, rotation: 4, opacity: .9, visible: true }
      ]
    })

    expect(useMixtapeStore.getState().tapes[0]?.artwork).toMatchObject({
      version: 2,
      layers: [{ kind: 'paper', pattern: 'lined' }, { kind: 'sticker', shape: 'die-cut', borderWidth: 10 }]
    })
  })

  it('supports positional cross-side edits with capacity-safe persistent undo and redo', () => {
    const id = useMixtapeStore.getState().createTape('Position test')
    useMixtapeStore.getState().setProfile(id, 'C46')
    useMixtapeStore.getState().appendTrack(id, 'A', reference('one', 8))
    useMixtapeStore.getState().appendTrack(id, 'A', reference('two', 6))
    useMixtapeStore.getState().appendTrack(id, 'B', reference('anchor', 20))

    expect(useMixtapeStore.getState().moveTrackAt(id, 'A', 1, 'B', 0)).toBe(false)
    expect(useMixtapeStore.getState().moveTrackAt(id, 'A', 1, 'A', 0)).toBe(true)
    expect(useMixtapeStore.getState().tapes[0]?.sides.A.map((track) => track.trackId)).toEqual(['two', 'one'])

    useMixtapeStore.getState().undoTracks(id)
    expect(useMixtapeStore.getState().tapes[0]?.sides.A.map((track) => track.trackId)).toEqual(['one', 'two'])
    useMixtapeStore.getState().redoTracks(id)
    expect(useMixtapeStore.getState().tapes[0]?.sides.A.map((track) => track.trackId)).toEqual(['two', 'one'])

    useMixtapeStore.getState().removeTrack(id, 'B', 0)
    expect(useMixtapeStore.getState().moveTrackAt(id, 'A', 0, 'B', 0)).toBe(true)
    expect(useMixtapeStore.getState().tapes[0]?.sides).toMatchObject({ A: [{ trackId: 'one' }], B: [{ trackId: 'two' }] })
  })

  it('adds a multi-selection atomically and auto-flows it across legal side boundaries', () => {
    const id = useMixtapeStore.getState().createTape('Batch flow')
    useMixtapeStore.getState().setProfile(id, 'C46')
    expect(useMixtapeStore.getState().appendTracksReflow(id, [reference('one', 15), reference('two', 10), reference('three', 8)])).toBe(true)
    expect(useMixtapeStore.getState().tapes[0]?.sides).toMatchObject({ A: [{ trackId: 'one' }], B: [{ trackId: 'two' }, { trackId: 'three' }] })
    expect(useMixtapeStore.getState().appendTracksReflow(id, [reference('impossible', 30)])).toBe(false)
    expect(useMixtapeStore.getState().tapes[0]?.sides.B.map((track) => track.trackId)).toEqual(['two', 'three'])
  })
})
