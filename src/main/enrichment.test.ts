// @vitest-environment node
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { LibraryAlbum, LibrarySnapshot } from '../shared/library'
import { EnrichmentService } from './enrichment'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

const album: LibraryAlbum = {
  id: 'album-1', title: 'Test Album', artist: 'Test Artist', catalog: 'TP-TEST',
  palette: ['#111', '#222', '#ddd'], tracks: []
}

const snapshot: LibrarySnapshot = { roots: [], albums: [album], issues: [], groupingIssues: [], scanning: false }

describe('artwork enrichment consent boundary', () => {
  it('makes no provider request before opt-in and applies nothing before explicit approval', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-enrichment-'))
    directories.push(directory)
    const calls: string[] = []
    const fetcher = async (url: string): Promise<Response> => {
      calls.push(url)
      if (url.includes('/ws/2/release-group/')) return Response.json({
        'release-groups': [{
          id: '11111111-1111-4111-8111-111111111111', title: 'Test Album', score: 98,
          'first-release-date': '1987-04-03', 'primary-type': 'Album',
          'artist-credit': [{ name: 'Test Artist' }]
        }]
      })
      if (url.includes('/release-group/')) return Response.json({
        release: 'https://musicbrainz.org/release/22222222-2222-4222-8222-222222222222',
        images: [{
          id: '42', front: true, approved: true,
          image: 'https://coverartarchive.org/release/22222222-2222-4222-8222-222222222222/42.jpg',
          thumbnails: { '500': 'https://coverartarchive.org/release/22222222-2222-4222-8222-222222222222/42-500.jpg' }
        }]
      })
      return new Response(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), { headers: { 'content-type': 'image/png' } })
    }
    const service = new EnrichmentService(directory, fetcher, () => 1_700_000_000_000)
    await service.initialize()

    await expect(service.search(album)).rejects.toThrow('disabled')
    expect(calls).toHaveLength(0)
    expect(service.decorate(snapshot).albums[0]?.artworkUrl).toBeUndefined()

    await service.setEnabled(true)
    expect(calls).toHaveLength(0)
    const result = await service.search(album)
    expect(result.candidates).toHaveLength(1)
    expect(result.candidates[0]).toMatchObject({ score: 98, confidence: 'high', imageId: '42' })
    expect(calls).toHaveLength(3)
    expect(service.decorate(snapshot).albums[0]?.artworkUrl).toBeUndefined()

    await expect(service.approve(album.id, 'forged-candidate')).rejects.toThrow('no longer available')
    expect(calls).toHaveLength(3)
    await service.approve(album.id, result.candidates[0]!.id)
    expect(calls).toHaveLength(4)
    expect(service.decorate(snapshot).albums[0]).toMatchObject({
      artworkUrl: 'tape-art://album/album-1',
      artworkProvenance: { provider: 'cover-art-archive', imageId: '42' }
    })
    expect(await readFile(service.artworkPath(album.id) as string)).toEqual(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))

    await service.restoreLocalArtwork(album.id)
    expect(service.decorate(snapshot).albums[0]?.artworkUrl).toBeUndefined()
    expect(service.decorate(snapshot).albums[0]?.artworkProvenance).toBeUndefined()
    expect(service.artworkPath(album.id)).toBeUndefined()

    const cached = await service.search(album)
    expect(cached.fromCache).toBe(true)
    expect(calls).toHaveLength(4)

    await service.setEnabled(false)
    expect(calls).toHaveLength(4)
    expect(service.decorate(snapshot).albums[0]?.artworkUrl).toBeUndefined()
    const reopened = new EnrichmentService(directory, fetcher, () => 1_700_000_000_000)
    await reopened.initialize()
    expect(reopened.settings().enabled).toBe(false)
    expect(reopened.decorate(snapshot).albums[0]?.artworkProvenance).toBeUndefined()
    expect(reopened.artworkPath(album.id)).toBeUndefined()
  })

  it('does not cache an empty result when Cover Art Archive has a transient failure', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-enrichment-'))
    directories.push(directory)
    let now = 1_700_000_000_000
    let musicBrainzSearches = 0
    const fetcher = async (url: string): Promise<Response> => {
      if (url.includes('/ws/2/release-group/')) {
        musicBrainzSearches += 1
        return Response.json({
          'release-groups': [{ id: '11111111-1111-4111-8111-111111111111', title: 'Test Album', score: 98 }]
        })
      }
      if (url.includes('/release-group/')) return new Response('Temporarily unavailable', { status: 503 })
      throw new Error(`Unexpected provider URL: ${url}`)
    }
    const service = new EnrichmentService(directory, fetcher, () => now)
    await service.initialize()
    await service.setEnabled(true)

    await expect(service.search(album)).resolves.toMatchObject({ candidates: [], fromCache: false })
    now += 2_000
    await expect(service.search(album)).resolves.toMatchObject({ candidates: [], fromCache: false })
    expect(musicBrainzSearches).toBe(2)
  })
})
