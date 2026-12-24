import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import type { FileRow } from '../desktop/scanner'
import { Store } from '../desktop/store'

const file = (path: string, sig: string, p: Partial<FileRow> = {}): FileRow => ({ path, size: 10, mtime: 1, sig, art: null, title: path, artist: 'A', album: 'D', albumArtist: 'A', year: null, genre: null, no: 1, disc: 1, duration: 60, codec: 'x', rate: 44100, bits: null, channels: 2, comp: 0, ...p })
let s: Store
beforeEach(() => { s = new Store(':memory:') })
afterEach(() => s.close())

describe('memoria de la biblioteca', () => {
  it('un archivo movido conserva su identidad', () => {
    s.ingest([file('/a/1.mp3', 'huella')], () => true)
    const id = s.rows()[0].id
    s.ingest([file('/b/1.mp3', 'huella')], (p) => p !== '/a/1.mp3')
    expect(s.rows()).toMatchObject([{ id, path: '/b/1.mp3' }])
  })
  it('dos copias del mismo archivo son dos canciones', () => {
    s.ingest([file('/a/1.mp3', 'h')], () => true)
    s.ingest([file('/b/1.mp3', 'h')], () => true)
    expect(s.rows()).toHaveLength(2)
  })
  it('lo que desaparece se marca, no se borra, y vuelve solo', () => {
    s.ingest([file('/a/1.mp3', 'x'), file('/a/2.mp3', 'y')], () => true)
    s.reconcile(['/a/1.mp3'])
    expect(s.rows().map((r) => r.missing).sort()).toEqual([0, 1])
    s.reconcile(['/a/1.mp3', '/a/2.mp3'])
    expect(s.rows().every((r) => !r.missing)).toBe(true)
  })
  it('quitar una carpeta respeta lo que también cuelga de otra', () => {
    s.addFolder('/m'); s.addFolder('/m/rock')
    s.ingest([file('/m/rock/1.mp3', 'a'), file('/m/2.mp3', 'b')], () => true)
    s.removeFolder('/m', (f, d) => f.startsWith(d + '/'))
    expect(s.rows().map((r) => r.path)).toEqual(['/m/rock/1.mp3'])
  })
  it('ajustes desconocidos o ausentes no rompen nada', () => {
    s.saveSettings({ volume: 0.3, ...({ raro: 1 } as object) })
    expect(s.settings()).toMatchObject({ volume: 0.3, reverse: 'both' })
    expect(s.settings()).not.toHaveProperty('raro')
  })
  it('las mixtapes se guardan y al tirarlas se va también su decoración', () => {
    s.saveMixtape({ id: 'm', title: 'T', length: 60, a: ['1'], b: [], createdAt: 1, updatedAt: 1 })
    s.saveTape('m', { plays: 2 })
    expect(s.mixtapes()).toHaveLength(1)
    s.deleteMixtape('m')
    expect([s.mixtapes(), s.tapes()]).toEqual([[], {}])
  })
})
