import { describe, expect, it } from 'vitest'
import { groupAlbums, type Row } from '../desktop/grouping'

let n = 0
const row = (p: Partial<Row>): Row => ({ id: `f${n++}`, path: `/m/${n}.mp3`, art: null, title: 't', artist: 'A', album: 'Disco', albumArtist: '', year: 1990, genre: null, no: 1, disc: 1, duration: 100, codec: '', rate: 44100, bits: null, channels: 2, comp: 0, missing: 0, added: n, ...p })
const run = (r: Row[]) => groupAlbums(r, 'Varios artistas', 'Desconocido')

describe('agrupar discos', () => {
  it('une los CD de un mismo álbum y ordena por disco y pista', () => {
    const g = run([row({ path: '/m/X/CD2/1.mp3', album: 'Doble (Disc 2)', albumArtist: 'A', title: 'c' }), row({ path: '/m/X/CD1/2.mp3', album: 'Doble (Disc 1)', albumArtist: 'A', no: 2, title: 'b' }), row({ path: '/m/X/CD1/1.mp3', album: 'Doble (Disc 1)', albumArtist: 'A', title: 'a' })])
    expect(g).toHaveLength(1)
    expect(g[0].title).toBe('Doble')
    expect(g[0].tracks.map((t) => t.title)).toEqual(['a', 'b', 'c'])
  })
  it('un recopilatorio sin artista de álbum queda como varios', () => {
    const g = run(['Uno', 'Dos', 'Tres'].map((artist, i) => row({ path: `/m/Reco/${i}.mp3`, artist, album: 'Éxitos 88', no: i })))
    expect(g).toHaveLength(1)
    expect(g[0].artist).toBe('Varios artistas')
  })
  it('dos discos homónimos de artistas distintos no se mezclan', () => {
    expect(run([row({ path: '/m/a/1.mp3', album: 'Grandes Éxitos', albumArtist: 'A' }), row({ path: '/m/b/1.mp3', album: 'Grandes Éxitos', albumArtist: 'B' })])).toHaveLength(2)
  })
  it('sin etiquetas agrupa por carpeta y lo dice', () => {
    const g = run([row({ path: '/m/Demos/1.mp3', album: '', artist: '' }), row({ path: '/m/Demos/2.mp3', album: '', artist: '', no: 2 })])
    expect(g).toHaveLength(1)
    expect(g[0]).toMatchObject({ title: 'Demos', loose: true, artist: 'Desconocido' })
  })
  it('acentos y mayúsculas no parten un disco; el identificador no depende de la ruta', () => {
    const a = run([row({ path: '/m/1.mp3', album: 'Canción', albumArtist: 'Ánima' }), row({ path: '/m/2.mp3', album: 'CANCION', albumArtist: 'anima', no: 2 })])
    const b = run([row({ path: '/otro/9.mp3', album: 'Canción', albumArtist: 'Ánima' })])
    expect(a).toHaveLength(1)
    expect(a[0].id).toBe(b[0].id)
  })
})
