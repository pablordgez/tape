import { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { FolderOpen, FolderPlus, RefreshCw, Search, SlidersHorizontal, X } from 'lucide-react'
import type { GroupingResolution, LibraryAlbum, LibrarySnapshot } from '../../../shared/library'
import { allocateAlbum, CassetteCapacityError, formatDuration } from '../domain/cassette'
import { virtualWindow, type VirtualWindow } from '../domain/virtualWindow'
import { useI18n, type MessageKey } from '../i18n'
import { renderArtwork } from '../artwork/renderArtwork'
import type { ArtworkDocument } from '../../../shared/mixtape'

interface CollectionViewProps {
  snapshot: LibrarySnapshot
  error: string | null
  onSelect: (albumId: string) => void
  onAddFolders: () => Promise<void>
  onRescan: () => Promise<void>
  onCancelScan: () => Promise<void>
  onRemoveRoot: (rootId: string) => Promise<void>
  onResolveGrouping: (groupId: string, resolution: GroupingResolution) => Promise<void>
}

interface AlbumSpineProps {
  album: LibraryAlbum
  index: number
  onSelect: (albumId: string) => void
}

const SPINE_MIN_WIDTH = 84
const SPINE_MAX_WIDTH = 168
const SPINE_VIEWPORT_RATIO = 0.083
const SPINE_GAP = 7

function spineTitleSize(title: string): number {
  const length = Array.from(title).length
  const longestWord = Math.max(0, ...title.trim().split(/\s+/u).map((word) => Array.from(word).length))
  const titleSize = length > 54 ? 11 : length > 36 ? 13 : length > 22 ? 15 : 18
  const wordSize = longestWord > 28 ? 8 : longestWord > 23 ? 9 : longestWord > 18 ? 10 : longestWord > 14 ? 12 : longestWord > 10 ? 14 : 18
  return Math.min(titleSize, wordSize)
}

function parseHex(color: string): readonly [number, number, number] | null {
  const value = color.trim().replace(/^#/, '')
  const expanded = value.length === 3 ? value.split('').map((channel) => channel.repeat(2)).join('') : value
  if (!/^[\da-f]{6}$/i.test(expanded)) return null
  return [Number.parseInt(expanded.slice(0, 2), 16), Number.parseInt(expanded.slice(2, 4), 16), Number.parseInt(expanded.slice(4, 6), 16)]
}

function readableInk(background: string, darken = 1): string {
  const rgb = parseHex(background)
  if (!rgb) return '#fffaf0'
  const channels = rgb.map((channel) => channel * darken / 255).map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
  const luminance = channels[0]! * .2126 + channels[1]! * .7152 + channels[2]! * .0722
  const darkContrast = (luminance + .05) / .055
  const lightContrast = 1.05 / (luminance + .05)
  return darkContrast >= lightContrast ? '#11110f' : '#fffaf0'
}

function SpineTitle({ title }: { title: string }): React.JSX.Element {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return undefined
    let frame = 0
    let active = true
    const fit = (): void => {
      if (!active || !element.clientWidth || !element.clientHeight) return
      element.style.fontSize = ''
      let size = Number.parseFloat(getComputedStyle(element).fontSize)
      const overflows = (): boolean => element.scrollHeight > element.clientHeight + 1 || element.scrollWidth > element.clientWidth + 1
      while (size > 5 && overflows()) {
        size = Math.max(5, size - .5)
        element.style.fontSize = `${size}px`
      }
    }
    const scheduleFit = (): void => {
      window.cancelAnimationFrame(frame)
      frame = window.requestAnimationFrame(fit)
    }
    const observer = new ResizeObserver(scheduleFit)
    observer.observe(element)
    if (element.parentElement) observer.observe(element.parentElement)
    scheduleFit()
    void document.fonts?.ready.then(scheduleFit)
    return () => {
      active = false
      window.cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [title])
  return <strong ref={ref}>{title}</strong>
}

function CraftSpine({ document }: { document: ArtworkDocument }): React.JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (ref.current) void renderArtwork(ref.current, document, 'jcard')
  }, [document])
  return <canvas ref={ref} className="spine-craft" width={1000} height={460} aria-hidden="true" />
}

const AlbumSpine = memo(function AlbumSpine({ album, index, onSelect }: AlbumSpineProps) {
  const { t } = useI18n()
  const duration = album.tracks.reduce((sum, track) => sum + track.durationMs, 0)
  let tapeLabel = 'DIGITAL'
  try {
    const allocations = allocateAlbum(album.tracks)
    tapeLabel = allocations[0] ? `${allocations[0].profile.id}${allocations.length > 1 ? ` ×${allocations.length}` : ''}` : 'DIGITAL'
  } catch (error) {
    if (!(error instanceof CassetteCapacityError)) throw error
  }
  const hasArtwork = album.appearance?.imageMode !== 'none' && Boolean(album.appearance?.customImageUrl || album.artworkUrl)
  const explicitInk = album.appearance?.paperColor
  const labelColor = album.appearance?.secondaryColor ?? album.palette[1]
  const caseColor = album.appearance?.primaryColor ?? album.palette[0]
  const titleSize = spineTitleSize(album.title)
  const style = {
    '--spine-a': caseColor,
    '--spine-b': labelColor,
    '--spine-paper': album.appearance?.paperColor ?? album.palette[2],
    '--spine-ink': explicitInk ?? (hasArtwork ? '#fffaf0' : readableInk(labelColor, .85)),
    '--spine-case-ink': explicitInk ?? readableInk(caseColor),
    '--spine-delay': `${Math.min(index, 20) * 38}ms`,
    '--spine-image': album.appearance?.imageMode === 'none' ? 'none' : (album.appearance?.customImageUrl ?? album.artworkUrl) ? `url("${album.appearance?.customImageUrl ?? album.artworkUrl}")` : 'none',
    '--spine-wear': album.appearance?.wear ?? 0,
    '--spine-title-size': `${titleSize}px`,
    '--spine-title-fluid': `${(titleSize / 15).toFixed(3)}vw`,
    '--spine-title-max': `${(titleSize * 1.34).toFixed(2)}px`
  } as CSSProperties
  const missingCount = album.tracks.filter((track) => !track.available).length

  return (
    <button className={`album-spine${hasArtwork ? ' has-artwork' : ''}${album.appearance?.typography === 'mono' ? ' spine-mono' : ''}`} style={style} data-custom-spine-ink={explicitInk ? 'true' : 'false'} aria-posinset={index + 1} onClick={() => onSelect(album.id)}>
      <span className="spine-plastic" aria-hidden="true" />
      {album.appearance?.craft?.layers.length ? <CraftSpine document={album.appearance.craft} /> : null}
      <span className="spine-label" title={`${album.title} — ${album.artist}`}>
        <span className="spine-catalog">{album.catalog}</span>
        <SpineTitle title={album.title} />
        <span>{album.artist}{album.edition ? ` · ${album.edition}` : ''}</span>
      </span>
      <span className="spine-meta">
        <span>{album.year ?? '—'}</span>
        <span>{tapeLabel}</span>
        <span>{formatDuration(duration)}</span>
      </span>
      {missingCount ? <span className="spine-missing" aria-label={t('spine.missing', { count: missingCount })}>! {missingCount}</span> : null}
    </button>
  )
})

function VirtualAlbumRow({ albums, onSelect }: { albums: LibraryAlbum[]; onSelect: (albumId: string) => void }): React.JSX.Element {
  const rowRef = useRef<HTMLDivElement>(null)
  const [layout, setLayout] = useState<{ itemWidth: number; window: VirtualWindow }>({ itemWidth: SPINE_MAX_WIDTH + SPINE_GAP, window: { start: 0, end: Math.min(20, albums.length) } })

  const recalculate = useCallback(() => {
    const row = rowRef.current
    if (!row) return
    const itemWidth = Math.min(SPINE_MAX_WIDTH, Math.max(SPINE_MIN_WIDTH, window.innerWidth * SPINE_VIEWPORT_RATIO)) + SPINE_GAP
    const nextWindow = virtualWindow(albums.length, row.scrollLeft, row.clientWidth, itemWidth)
    setLayout((current) => current.itemWidth === itemWidth && current.window.start === nextWindow.start && current.window.end === nextWindow.end
      ? current
      : { itemWidth, window: nextWindow })
  }, [albums.length])

  useEffect(() => {
    const row = rowRef.current
    if (!row) return undefined
    row.scrollLeft = 0
    recalculate()
    const observer = new ResizeObserver(recalculate)
    observer.observe(row)
    return () => observer.disconnect()
  }, [albums, recalculate])

  const rendered = albums.slice(layout.window.start, layout.window.end)
  return (
    <div ref={rowRef} className="album-row" onScroll={recalculate} data-rendered-albums={rendered.length} data-total-albums={albums.length}>
      <div className="album-track" style={{ width: `${Math.max(1, albums.length * layout.itemWidth)}px` }}>
        {rendered.map((album, offset) => {
          const index = layout.window.start + offset
          return <div className="album-slot" key={album.id} style={{ left: `${index * layout.itemWidth}px`, width: `${layout.itemWidth}px` }}><AlbumSpine album={album} index={index} onSelect={onSelect} /></div>
        })}
      </div>
    </div>
  )
}

type SortMode = 'artist' | 'title' | 'year'
type FilterMode = 'all' | 'album' | 'artist'
const SORT_ORDER: readonly SortMode[] = ['artist', 'title', 'year']

export function CollectionView({
  snapshot,
  error,
  onSelect,
  onAddFolders,
  onRescan,
  onCancelScan,
  onRemoveRoot,
  onResolveGrouping
}: CollectionViewProps): React.JSX.Element {
  const { t } = useI18n()
  const [query, setQuery] = useState('')
  const [sortMode, setSortMode] = useState<SortMode>('artist')
  const [filterMode, setFilterMode] = useState<FilterMode>('all')
  const deferredQuery = useDeferredValue(query.trim().toLocaleLowerCase())
  const trackCount = snapshot.albums.reduce((total, album) => total + album.tracks.length, 0)
  const nextSortMode = SORT_ORDER[(SORT_ORDER.indexOf(sortMode) + 1) % SORT_ORDER.length] ?? 'artist'
  const sortLabel = (mode: SortMode): string => t(`sort.${mode}` as MessageKey)

  const visibleAlbums = useMemo(() => snapshot.albums
    .filter((album) => {
      const haystack = filterMode === 'album' ? album.title : filterMode === 'artist' ? album.artist : `${album.title} ${album.artist}`
      return haystack.toLocaleLowerCase().includes(deferredQuery)
    })
    .sort((left, right) => {
      if (sortMode === 'title') return left.title.localeCompare(right.title)
      if (sortMode === 'year') return (left.year ?? 0) - (right.year ?? 0) || left.title.localeCompare(right.title)
      return left.artist.localeCompare(right.artist) || left.title.localeCompare(right.title)
    }), [deferredQuery, filterMode, snapshot.albums, sortMode])

  return (
    <main className="collection-view">
      <header className="collection-header">
        <div>
          <p className="eyebrow">{t('collection.eyebrow')}</p>
          <h1>{t('collection.title')}</h1>
          <p className="collection-count" role="status">{snapshot.scanning
            ? `${t(snapshot.scanProgress?.phase === 'discovering' ? 'collection.discovering' : snapshot.scanProgress?.phase === 'metadata' ? 'collection.metadata' : 'collection.reconciling')} · ${snapshot.scanProgress?.completed ?? 0}${snapshot.scanProgress?.total !== undefined ? ` / ${snapshot.scanProgress.total}` : ''}`
            : t('collection.counts', { albums: snapshot.albums.length, tracks: trackCount })}</p>
        </div>
        <button className="utility-button" onClick={() => void onAddFolders()} disabled={snapshot.scanning}>
          {snapshot.scanning ? <RefreshCw className="spin" size={17} /> : <FolderPlus size={17} />}
          {t(snapshot.scanning ? 'collection.scanning' : 'collection.addFolder')}
        </button>
      </header>

      {snapshot.roots.length ? (
        <section className="library-roots" aria-label={t('collection.folders')}>
          {snapshot.roots.map((root) => (
            <div className="library-root" key={root.id} title={root.path}>
              <FolderOpen size={13} />
              <span>{root.name}</span>
              <button aria-label={t('collection.removeRoot', { name: root.name })} onClick={() => void onRemoveRoot(root.id)}>
                <X size={12} />
              </button>
            </div>
          ))}
          <button className="rescan-button" onClick={() => void (snapshot.scanning ? onCancelScan() : onRescan())}>
            {snapshot.scanning ? <X size={13} /> : <RefreshCw size={13} />} {t(snapshot.scanning ? 'collection.cancelScan' : 'collection.rescan')}
          </button>
        </section>
      ) : null}

      {error ? <div className="library-error" role="alert">{error}</div> : null}
      {snapshot.issues.length ? (
        <details className="library-issues">
          <summary>{t(snapshot.issues.length === 1 ? 'collection.issue' : 'collection.issues', { count: snapshot.issues.length })}</summary>
          <ul>{snapshot.issues.slice(0, 20).map((issue) => <li key={`${issue.path}:${issue.message}`}>{issue.path}: {issue.message}</li>)}</ul>
        </details>
      ) : null}

      {snapshot.groupingIssues.length ? (
        <section className="grouping-review" aria-label={t('collection.groupingLabel')}>
          <header><div><p className="eyebrow">{t('collection.grouping')}</p><h2>{t('collection.ambiguous', { count: snapshot.groupingIssues.length })}</h2></div><p>{t('collection.groupingDetail')}</p></header>
          {snapshot.groupingIssues.map((issue) => <article key={issue.id}><div><strong>{issue.albumTitle}</strong><span>{issue.albumArtist}</span><small>{issue.folderNames.join(' · ')}</small></div><div><button onClick={() => void onResolveGrouping(issue.id, 'merge')}>{t('collection.merge')}</button><button onClick={() => void onResolveGrouping(issue.id, 'separate-by-folder')}>{t('collection.separate')}</button></div></article>)}
        </section>
      ) : null}

      {snapshot.roots.length === 0 && !snapshot.scanning ? (
        <section className="library-onboarding">
          <div className="empty-cassette" aria-hidden="true"><span /><span /></div>
          <p className="eyebrow">{t('collection.emptyLabel')}</p>
          <h2>{t('collection.emptyTitle')}</h2>
          <p>{t('collection.emptyDetail')}</p>
          <button className="primary-action" onClick={() => void onAddFolders()}>
            <FolderPlus size={18} /> {t('collection.chooseFolder')}
          </button>
          <small>MP3 · AAC/M4A · OGG/OPUS · FLAC · ALAC · WAV · AIFF</small>
        </section>
      ) : (
        <>
          <div className="collection-toolbar">
            <label className="search-field">
              <Search size={16} />
              <span className="sr-only">{t('collection.search')}</span>
              <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('collection.searchPlaceholder')} />
            </label>
            <div className="collection-filters" role="group" aria-label={t('collection.filterScope')}>
              {(['all', 'album', 'artist'] as const).map((mode) => <button key={mode} aria-pressed={filterMode === mode} onClick={() => setFilterMode(mode)}>{t(`collection.filter.${mode}` as 'collection.filter.all' | 'collection.filter.album' | 'collection.filter.artist')}</button>)}
            </div>
            <button
              className="icon-button sort-button"
              aria-label={t('collection.sortBy', { mode: sortLabel(nextSortMode) })}
              title={t('collection.currentSort', { current: sortLabel(sortMode), next: sortLabel(nextSortMode) })}
              onClick={() => setSortMode(nextSortMode)}
            >
              <SlidersHorizontal size={17} />
              <span>{sortMode}</span>
            </button>
          </div>

          <section className="tape-cabinet" aria-label={t('collection.cassettes')}>
            <div className="cabinet-number" aria-hidden="true">01</div>
            <div className="cabinet-groove" aria-hidden="true" />
            <VirtualAlbumRow albums={visibleAlbums} onSelect={onSelect} />
            <div className="shelf-edge">
              <span>{t('collection.library')}</span>
              <span>{t('collection.order', { mode: sortLabel(sortMode).toUpperCase() })}</span>
            </div>
          </section>

          {visibleAlbums.length === 0 ? <div className="empty-state">{t('collection.noMatch', { query })}</div> : null}
        </>
      )}
    </main>
  )
}
