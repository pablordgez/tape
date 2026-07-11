// @vitest-environment node
import { describe, expect, it } from 'vitest'
import type { LibraryTrack } from '../shared/library'
import { groupAlbums, type ParsedTrack } from './library'

function parsed(id: string, folder: string, year?: number, releaseKey?: string): ParsedTrack {
  const track: LibraryTrack = {
    id,
    title: `Track ${id}`,
    artist: 'The Archive',
    album: 'Shared Title',
    albumArtist: 'The Archive',
    durationMs: 180_000,
    trackNumber: Number(id) || 1,
    discNumber: 1,
    format: 'FLAC',
    playbackMode: 'direct',
    available: true
  }
  return {
    track,
    filePath: `${folder}/${id}.flac`,
    pathKey: `${folder}/${id}.flac`,
    rootId: 'root',
    fingerprint: `fingerprint-${id}`,
    sizeBytes: 100,
    mtimeMs: 1,
    year,
    releaseKey,
    releaseFolder: folder
  }
}

describe('edition-aware album grouping', () => {
  it('flags matching metadata across release folders and persists a separate-by-folder decision', () => {
    const tracks = [parsed('1', 'library/first-copy', 2001), parsed('2', 'library/second-copy', 2001)]
    const unresolved = groupAlbums(tracks)
    expect(unresolved.albums).toHaveLength(1)
    expect(unresolved.groupingIssues).toHaveLength(1)
    expect(unresolved.groupingIssues[0]?.folderNames).toEqual(['first-copy', 'second-copy'])

    const issueId = unresolved.groupingIssues[0]!.id
    const resolved = groupAlbums(tracks, new Map([[issueId, 'separate-by-folder']]))
    expect(resolved.groupingIssues).toHaveLength(0)
    expect(resolved.albums.map((album) => album.edition)).toEqual(['first-copy', 'second-copy'])
    expect(new Set(resolved.albums.map((album) => album.id)).size).toBe(2)
  })

  it('keeps conflicting release metadata as distinct editions automatically', () => {
    const result = groupAlbums([
      parsed('1', 'library/remaster', 2024, 'release-new'),
      parsed('2', 'library/original', 1987, 'release-old')
    ])
    expect(result.groupingIssues).toHaveLength(0)
    expect(result.albums).toHaveLength(2)
    expect(result.albums.map((album) => album.year).sort()).toEqual([1987, 2024])
  })

  it('keeps multi-disc folders together when they share one release folder', () => {
    const result = groupAlbums([parsed('1', 'library/box-set', 1999), parsed('2', 'library/box-set', 1999)])
    expect(result.groupingIssues).toHaveLength(0)
    expect(result.albums).toHaveLength(1)
    expect(result.albums[0]?.tracks).toHaveLength(2)
  })

  it('uses folder proximity when one format omits album-artist metadata', () => {
    const tagged = parsed('1', 'library/mixed-codecs', 2003)
    const untagged = parsed('2', 'library/mixed-codecs', 2003)
    untagged.track.artist = 'Unknown artist'
    untagged.track.albumArtist = 'Unknown artist'
    const result = groupAlbums([tagged, untagged])
    expect(result.albums).toHaveLength(1)
    expect(result.albums[0]).toMatchObject({ artist: 'The Archive', tracks: [{ id: '1' }, { id: '2' }] })
  })
})
