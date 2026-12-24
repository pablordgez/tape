import { describe, expect, it } from 'vitest'
import type { Album, Track } from '../shared/types'
import { allocate, bestSplit, layout, LEAD, packRadius, room, sideSeconds, smallest, tapesOfAlbum, used } from '../room/src/tape/model'

const track = (min: number, i = 0): Track => ({ id: `t${i}`, title: `${i}`, artist: 'x', album: 'y', albumArtist: 'x', duration: min * 60, no: i, disc: 1, codec: '', sampleRate: 44100, channels: 2 })
const many = (...m: number[]) => m.map(track)

describe('reparto en cintas', () => {
  it('elige la medida real más corta que lo admite', () => {
    expect(allocate(many(10, 10, 10, 10))).toMatchObject([{ length: 46 }])
    expect(allocate(many(14, 14, 14, 14))).toMatchObject([{ length: 60 }])
    expect(allocate(many(22, 22, 22, 22))).toMatchObject([{ length: 90 }])
  })
  it('conserva el orden y nunca parte ni pierde una canción', () => {
    for (let s = 0; s < 200; s++) {
      const list = Array.from({ length: 1 + (s % 37) }, (_, i) => track(1 + ((s * 7 + i * 13) % 17), i)), out = allocate(list)
      expect(out.flatMap((v) => [...v.a, ...v.b])).toEqual(list)
      for (const v of out) for (const side of [v.a, v.b]) expect(used(layout(side))).toBeLessThanOrEqual(sideSeconds(v.length))
    }
  })
  it('usa varios volúmenes cuando no cabe en una de 120', () => {
    const v = allocate(many(...Array(20).fill(10)))
    expect(v).toHaveLength(2)
    expect(v.every((x) => x.length <= 120)).toBe(true)
  })
  it('una canción más larga que cualquier cara va sola en una cinta a medida', () => {
    const v = allocate(many(5, 75, 5))
    expect(v.map((x) => x.a.length + x.b.length)).toEqual([1, 1, 1])
    expect(v[1].length).toBeGreaterThan(120)
  })
  it('corta donde la cara larga queda más corta', () => {
    expect(bestSplit(many(10, 10, 10, 30)).at).toBe(3)
    expect(smallest(sideSeconds(46))).toBe(46)
    expect(smallest(sideSeconds(120) + 1)).toBeUndefined()
  })
  it('las medidas que sobran cuentan la guía inicial', () => {
    expect(room(60, [], track(30))).toBeCloseTo(-LEAD)
    expect(room(60, many(10), track(10))).toBeCloseTo(600 - LEAD)
  })
  it('numera los volúmenes y mantiene el identificador estable', () => {
    const a: Album = { id: 'd', title: 'D', artist: 'A', tracks: many(...Array(20).fill(10)), addedAt: 0 }
    expect(tapesOfAlbum(a).map((t) => [t.id, t.vol, t.vols])).toEqual([['d#1', 1, 2], ['d#2', 2, 2]])
  })
  it('la bobina crece como la de verdad', () => {
    expect(packRadius(0, 60)).toBeCloseTo(0.108)
    expect(packRadius(1800, 60)).toBeGreaterThan(0.23)
    expect(packRadius(1800, 60)).toBeLessThan(0.26)
  })
})
