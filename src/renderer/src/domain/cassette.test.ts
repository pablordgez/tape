import { describe, expect, it } from 'vitest'
import {
  allocateAlbum,
  CassetteCapacityError,
  MINUTE_MS,
  STANDARD_TAPES,
  type TapeTrack
} from './cassette'

const track = (id: string, minutes: number): TapeTrack => ({
  id,
  title: `Track ${id}`,
  durationMs: minutes * MINUTE_MS
})

describe('allocateAlbum', () => {
  it('uses authentic standard side capacities', () => {
    expect(STANDARD_TAPES.map(({ id, minutesPerSide }) => [id, minutesPerSide])).toEqual([
      ['C46', 23],
      ['C60', 30],
      ['C74', 37],
      ['C90', 45],
      ['C100', 50],
      ['C110', 55],
      ['C120', 60]
    ])
  })

  it('chooses the smallest tape that fits both sides', () => {
    const [cassette] = allocateAlbum([track('1', 20), track('2', 20)])

    expect(cassette?.profile.id).toBe('C46')
    expect(cassette?.sides[0].tracks).toHaveLength(1)
    expect(cassette?.sides[1].tracks).toHaveLength(1)
  })

  it('never cuts a track to balance sides', () => {
    const [cassette] = allocateAlbum([track('1', 25), track('2', 25), track('3', 25)])

    expect(cassette?.profile.id).toBe('C100')
    expect(cassette?.sides[0].tracks.map(({ id }) => id)).toEqual(['1', '2'])
    expect(cassette?.sides[1].tracks.map(({ id }) => id)).toEqual(['3'])
  })

  it('creates the minimum sequential multi-tape set for a long album', () => {
    const allocation = allocateAlbum([
      track('1', 30),
      track('2', 30),
      track('3', 30),
      track('4', 30),
      track('5', 30)
    ])

    expect(allocation).toHaveLength(2)
    expect(allocation[0]?.profile.id).toBe('C120')
    expect(allocation[1]?.profile.id).toBe('C60')
    expect(allocation.flatMap(({ sides }) => sides.flatMap(({ tracks }) => tracks.map(({ id }) => id)))).toEqual([
      '1',
      '2',
      '3',
      '4',
      '5'
    ])
  })

  it('rejects a song longer than the largest real side', () => {
    expect(() => allocateAlbum([track('epic', 61)])).toThrow(CassetteCapacityError)
  })
})
