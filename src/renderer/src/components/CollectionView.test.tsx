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

  it('keeps long spine titles inside a fixed artwork viewport with a bounded font size', async () => {
    const longTitleAlbum = { ...album(0), title: 'An intentionally extremely long album title that must never resize the physical spine artwork panel' }
    const snapshot: LibrarySnapshot = {
      roots: [{ id: 'root', name: 'Music', path: 'C:\\Music' }],
      albums: [longTitleAlbum], issues: [], groupingIssues: [], scanning: false
    }
    const { container } = render(<CollectionView snapshot={snapshot} error={null} onSelect={vi.fn()} onAddFolders={vi.fn()} onRescan={vi.fn()} onCancelScan={vi.fn()} onRemoveRoot={vi.fn()} onResolveGrouping={vi.fn()} />)
    await waitFor(() => expect(container.querySelector('.album-spine')).toBeInTheDocument())
    const spine = container.querySelector('.album-spine') as HTMLElement
    expect(spine.style.getPropertyValue('--spine-title-size')).toBe('11px')
    expect(container.querySelector('.spine-label')).toHaveAttribute('title', `${longTitleAlbum.title} — ${longTitleAlbum.artist}`)
  })

  it('shrinks unbroken title words and chooses readable ink unless customized', async () => {
    const longWordAlbum = { ...album(0), title: 'Supercalifragilisticexpialidocious' }
    const lightLabelAlbum = { ...album(1), palette: ['#333333', '#f5f5f0', '#777777'] as const }
    const customInkAlbum = {
      ...album(2),
      appearance: {
        presetId: 'custom' as const,
        primaryColor: '#222222', secondaryColor: '#eeeeee', paperColor: '#c2185b', imageMode: 'none' as const,
        typography: 'editorial' as const, wear: 0, updatedAt: new Date(0).toISOString()
      }
    }
    const snapshot: LibrarySnapshot = {
      roots: [{ id: 'root', name: 'Music', path: 'C:\\Music' }],
      albums: [longWordAlbum, lightLabelAlbum, customInkAlbum], issues: [], groupingIssues: [], scanning: false
    }
    const { container } = render(<CollectionView snapshot={snapshot} error={null} onSelect={vi.fn()} onAddFolders={vi.fn()} onRescan={vi.fn()} onCancelScan={vi.fn()} onRemoveRoot={vi.fn()} onResolveGrouping={vi.fn()} />)
    await waitFor(() => expect(container.querySelectorAll('.album-spine')).toHaveLength(3))
    const spines = Array.from(container.querySelectorAll<HTMLElement>('.album-spine'))
    expect(spines[0]?.style.getPropertyValue('--spine-title-size')).toBe('8px')
    expect(spines[0]?.style.getPropertyValue('--spine-ink')).toBe('#fffaf0')
    expect(spines[1]?.style.getPropertyValue('--spine-ink')).toBe('#11110f')
    expect(spines[2]?.style.getPropertyValue('--spine-ink')).toBe('#c2185b')
    expect(spines[2]).toHaveAttribute('data-custom-spine-ink', 'true')
  })

  it('does not alternate cassette heights or tilt patterns by collection position', async () => {
    const snapshot: LibrarySnapshot = {
      roots: [{ id: 'root', name: 'Music', path: 'C:\\Music' }],
      albums: [album(0), album(1), album(2), album(3)], issues: [], groupingIssues: [], scanning: false
    }
    const { container } = render(<CollectionView snapshot={snapshot} error={null} onSelect={vi.fn()} onAddFolders={vi.fn()} onRescan={vi.fn()} onCancelScan={vi.fn()} onRemoveRoot={vi.fn()} onResolveGrouping={vi.fn()} />)
    await waitFor(() => expect(container.querySelectorAll('.album-spine')).toHaveLength(4))
    for (const spine of container.querySelectorAll('.album-spine')) {
      expect(spine).not.toHaveAttribute('data-even')
      expect(spine).not.toHaveAttribute('data-third')
    }
  })
})
