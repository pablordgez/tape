import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { LibraryAlbum, LibrarySnapshot } from '../../../shared/library'
import { CollectionView } from './CollectionView'

beforeAll(() => {
  class TestResizeObserver {
    observe(): void {}
    disconnect(): void {}
    unobserve(): void {}
  }
  vi.stubGlobal('ResizeObserver', TestResizeObserver)
})

const album = (index: number): LibraryAlbum => ({
  id: `album-${index}`,
  title: `Album ${String(index).padStart(5, '0')}`,
  artist: `Artist ${String(index).padStart(5, '0')}`,
  palette: ['#d96535', '#282a24', '#e6d6b8'],
  catalog: `TP-${index}`,
  tracks: [{
    id: `track-${index}`,
    title: 'Track',
    artist: `Artist ${index}`,
    album: `Album ${index}`,
    albumArtist: `Artist ${index}`,
    durationMs: 180_000,
    trackNumber: 1,
    discNumber: 1,
    format: 'FLAC',
    playbackMode: 'direct',
    available: true
  }]
})

describe('large collection shelf', () => {
  it('keeps the mounted cassette DOM bounded for a 50,000-album catalog', async () => {
    const snapshot: LibrarySnapshot = {
      roots: [{ id: 'root', name: 'Music', path: 'C:\\Music' }],
      albums: Array.from({ length: 50_000 }, (_, index) => album(index)),
      issues: [],
      groupingIssues: [],
      scanning: false
    }
    const { container } = render(<CollectionView snapshot={snapshot} error={null} onSelect={vi.fn()} onAddFolders={vi.fn()} onRescan={vi.fn()} onCancelScan={vi.fn()} onRemoveRoot={vi.fn()} onResolveGrouping={vi.fn()} />)
    expect(screen.getByText('50000 albums · 50000 tracks')).toBeInTheDocument()
    await waitFor(() => expect(Number(container.querySelector('.album-row')?.getAttribute('data-total-albums'))).toBe(50_000))
    expect(container.querySelectorAll('.album-spine').length).toBeLessThanOrEqual(20)
  })

  it('scopes collection search to album titles or artists', async () => {
    const snapshot: LibrarySnapshot = {
      roots: [{ id: 'root', name: 'Music', path: 'C:\\Music' }],
      albums: [album(0), album(1)],
      issues: [], groupingIssues: [], scanning: false
    }
    const { container } = render(<CollectionView snapshot={snapshot} error={null} onSelect={vi.fn()} onAddFolders={vi.fn()} onRescan={vi.fn()} onCancelScan={vi.fn()} onRemoveRoot={vi.fn()} onResolveGrouping={vi.fn()} />)
    const view = within(container)
    fireEvent.change(view.getByPlaceholderText('Find a tape or artist…'), { target: { value: 'Album 00000' } })
    fireEvent.click(view.getByRole('button', { name: 'Artists' }))
    await waitFor(() => expect(container.querySelector('.album-row')?.getAttribute('data-total-albums')).toBe('0'))
    fireEvent.click(view.getByRole('button', { name: 'Albums' }))
    await waitFor(() => expect(container.querySelector('.album-row')?.getAttribute('data-total-albums')).toBe('1'))
  })
})
