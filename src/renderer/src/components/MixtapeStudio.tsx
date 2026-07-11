import { ArrowDown, ArrowUp, CassetteTape, Disc3, GripVertical, Plus, Radio, Redo2, RotateCcw, Search, Trash2, Undo2 } from 'lucide-react'
import { Fragment, useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent } from 'react'
import type { LibraryAlbum, LibraryTrack } from '../../../shared/library'
import { formatDuration, STANDARD_TAPES, type TapeSideLabel } from '../domain/cassette'
import { canAppendTrack, sideCapacity, sideDuration, type Mixtape, type MixtapeTrackRef } from '../domain/mixtape'
import { useMixtapeStore } from '../store/useMixtapeStore'
import { useTapeStore } from '../store/useTapeStore'
import { ArtworkEditor } from './ArtworkEditor'

interface MixtapeStudioProps {
  albums: LibraryAlbum[]
  onAddFolders: () => Promise<void>
  onRepairTrack: (trackId: string) => Promise<void>
}

const asReference = (track: LibraryTrack): MixtapeTrackRef => ({
  trackId: track.id,
  title: track.title,
  artist: track.artist,
  durationMs: track.durationMs
})

export function MixtapeStudio({ albums, onAddFolders, onRepairTrack }: MixtapeStudioProps): React.JSX.Element {
  const persistenceReady = useMixtapeStore((state) => state.persistenceReady)
  const tapes = useMixtapeStore((state) => state.tapes)
  const activeTapeId = useMixtapeStore((state) => state.activeTapeId)
  const activeTape = tapes.find((tape) => tape.id === activeTapeId) ?? null
  const createTape = useMixtapeStore((state) => state.createTape)
  const setActiveTape = useMixtapeStore((state) => state.setActiveTape)
  const deleteTape = useMixtapeStore((state) => state.deleteTape)
  const renameTape = useMixtapeStore((state) => state.renameTape)
  const setProfile = useMixtapeStore((state) => state.setProfile)
  const setSourceAlbum = useMixtapeStore((state) => state.setSourceAlbum)
  const appendTrack = useMixtapeStore((state) => state.appendTrack)
  const appendTracksReflow = useMixtapeStore((state) => state.appendTracksReflow)
  const insertTrack = useMixtapeStore((state) => state.insertTrack)
  const removeTrack = useMixtapeStore((state) => state.removeTrack)
  const moveTrack = useMixtapeStore((state) => state.moveTrack)
  const moveTrackToSide = useMixtapeStore((state) => state.moveTrackToSide)
  const moveTrackAt = useMixtapeStore((state) => state.moveTrackAt)
  const undoTracks = useMixtapeStore((state) => state.undoTracks)
  const redoTracks = useMixtapeStore((state) => state.redoTracks)
  const trackHistory = useMixtapeStore((state) => state.trackHistory)
  const clearTracks = useMixtapeStore((state) => state.clearTracks)
  const reflowTracks = useMixtapeStore((state) => state.reflowTracks)
  const setArtwork = useMixtapeStore((state) => state.setArtwork)
  const deckAlbumId = useTapeStore((state) => state.deckAlbumId)
  const deckMixtapeId = useTapeStore((state) => state.deckMixtapeId)
  const loadMixtape = useTapeStore((state) => state.loadMixtape)
  const navigate = useTapeStore((state) => state.navigate)
  const [workspace, setWorkspace] = useState<'tracks' | 'artwork'>('tracks')
  const [capacityMessage, setCapacityMessage] = useState('')
  const [libraryQuery, setLibraryQuery] = useState('')
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const [selectedTrackIds, setSelectedTrackIds] = useState<Set<string>>(() => new Set())
  const searchRef = useRef<HTMLInputElement>(null)
  const deferredQuery = useDeferredValue(libraryQuery.trim().toLocaleLowerCase())

  const libraryTrackCount = useMemo(() => albums.reduce((count, album) => count + album.tracks.length, 0), [albums])
  const libraryTrackById = useMemo(() => new Map(albums.flatMap((album) => album.tracks).map((track) => [track.id, track])), [albums])
  const deckOccupied = Boolean(deckAlbumId || (deckMixtapeId && deckMixtapeId !== activeTape?.id))
  const activeHistory = activeTape ? trackHistory[activeTape.id] : undefined
  const visibleAlbums = useMemo(() => albums.map((album) => ({
    album,
    tracks: album.tracks.filter((track) => `${track.title} ${track.artist} ${album.title} ${album.artist}`.toLocaleLowerCase().includes(deferredQuery))
  })).filter((entry) => entry.tracks.length), [albums, deferredQuery])

  useEffect(() => {
    const focusSearch = (event: KeyboardEvent): void => {
      if (event.key !== '/' || (event.target as HTMLElement | null)?.matches('input, textarea, select, [contenteditable="true"]')) return
      event.preventDefault()
      searchRef.current?.focus()
    }
    window.addEventListener('keydown', focusSearch)
    return () => window.removeEventListener('keydown', focusSearch)
  }, [])

  const addTrack = (track: LibraryTrack, preferredSide?: TapeSideLabel): void => {
    if (!activeTape) return
    const reference = asReference(track)
    const sides: TapeSideLabel[] = preferredSide ? [preferredSide] : ['A', 'B']
    const available = sides.find((side) => canAppendTrack(activeTape, side, reference))
    if (!available || !appendTrack(activeTape.id, available, reference)) {
      setCapacityMessage(`“${track.title}” will not fit on ${preferredSide ? `Side ${preferredSide}` : 'either side'} without cutting the song.`)
      return
    }
    setCapacityMessage('')
  }

  const addSelectedTracks = (): void => {
    if (!activeTape || !selectedTrackIds.size) return
    const tracks = albums.flatMap((album) => album.tracks).filter((track) => track.available && selectedTrackIds.has(track.id)).map(asReference)
    if (!appendTracksReflow(activeTape.id, tracks)) {
      setCapacityMessage('The selected songs cannot fit on this tape without cutting one. Choose a longer tape or fewer songs.')
      return
    }
    setSelectedTrackIds(new Set())
    setCapacityMessage('')
  }

  const dropAt = (event: DragEvent, toSide: TapeSideLabel, toIndex: number): void => {
    event.preventDefault()
    setDropTarget(null)
    if (!activeTape) return
    let payload: { kind: 'arranged'; side: TapeSideLabel; index: number } | { kind: 'library'; trackId: string }
    try { payload = JSON.parse(event.dataTransfer.getData('application/x-tape-track')) as typeof payload } catch { return }
    const accepted = payload.kind === 'library'
      ? (() => { const track = libraryTrackById.get(payload.trackId); return track ? insertTrack(activeTape.id, toSide, toIndex, asReference(track)) : false })()
      : moveTrackAt(activeTape.id, payload.side, payload.index, toSide, toIndex)
    if (!accepted) {
      setCapacityMessage(`Side ${toSide} has no room for that complete song.`)
    } else {
      setCapacityMessage('')
    }
  }

  if (!persistenceReady) return <main className="studio-view"><section className="studio-empty" role="status"><CassetteTape size={42} /><p>Opening your saved tape box…</p></section></main>

  return (
    <main className="studio-view">
      <header className="studio-heading">
        <div><p className="eyebrow">Mixtape studio / blank stock</p><h1>Make a tape.</h1></div>
        <button className="primary-action studio-new" onClick={() => createTape(`Mixtape ${tapes.length + 1}`)}><Plus size={14} /> New blank tape</button>
      </header>

      <div className="mixtape-manager">
        <aside className="mixtape-shelf">
          <header><span>SAVED TAPES</span><span>{tapes.length}</span></header>
          {tapes.map((tape) => (
            <button key={tape.id} className={activeTape?.id === tape.id ? 'active' : ''} onClick={() => setActiveTape(tape.id)}>
              <CassetteTape size={18} /><span><strong>{tape.title}</strong><small>{tape.profileId} · {tape.sides.A.length + tape.sides.B.length} tracks</small></span>
              {deckMixtapeId === tape.id ? <i title="Loaded in player" /> : null}
            </button>
          ))}
          {!tapes.length ? <p>No handmade tapes yet. Start with a blank.</p> : null}
        </aside>

        {!activeTape ? (
          <section className="studio-empty mixtape-welcome"><CassetteTape size={42} /><p>Create a blank cassette, choose its real-world length, then arrange music and draw the complete wraparound artwork.</p><button className="primary-action" onClick={() => createTape('My first mixtape')}>Create first tape</button></section>
        ) : (
          <section className="mixtape-editor">
            <header className="mixtape-editor-heading">
              <div className="mixtape-title-block">
                <label>TAPE TITLE<input value={activeTape.title} onChange={(event) => renameTape(activeTape.id, event.target.value)} /></label>
                <label>TAPE LENGTH<select value={activeTape.profileId} onChange={(event) => {
                  const nextProfile = event.target.value as Mixtape['profileId']
                  const nextCapacity = sideCapacity(nextProfile)
                  if (sideDuration(activeTape.sides.A) > nextCapacity || sideDuration(activeTape.sides.B) > nextCapacity) {
                    setCapacityMessage(`${nextProfile} is too short for the current arrangement. Reorder or remove tracks first.`)
                    return
                  }
                  setProfile(activeTape.id, nextProfile)
                  setCapacityMessage('')
                }}>
                  {STANDARD_TAPES.map((profile) => <option key={profile.id} value={profile.id}>{profile.id} · {profile.minutesPerSide} min/side</option>)}
                </select></label>
                <label>RECORDING SOURCE<select value={activeTape.sourceAlbumId ?? ''} onChange={(event) => setSourceAlbum(activeTape.id, event.target.value || null)}>
                  <option value="">Choose an album…</option>
                  {albums.map((album) => <option key={album.id} value={album.id}>{album.artist} — {album.title}</option>)}
                </select></label>
              </div>
              <div className="mixtape-editor-actions">
                <button className="load-deck-action" disabled={deckOccupied || !activeTape.sourceAlbumId} title={!activeTape.sourceAlbumId ? 'Choose a recording source first' : deckOccupied ? 'Eject the tape already in the player first' : 'Load this blank tape'} onClick={() => { loadMixtape(activeTape.id); navigate('player') }}><Radio size={14} /> {deckMixtapeId === activeTape.id ? 'Open in player' : 'Load into player'}</button>
                <button className="danger-action" disabled={deckMixtapeId === activeTape.id} onClick={() => deleteTape(activeTape.id)}><Trash2 size={13} /> Delete</button>
              </div>
            </header>

            <nav className="studio-tabs" aria-label="Mixtape workspace">
              <button className={workspace === 'tracks' ? 'active' : ''} onClick={() => setWorkspace('tracks')}>01 / TRACKS & RECORDING</button>
              <button className={workspace === 'artwork' ? 'active' : ''} onClick={() => setWorkspace('artwork')}>02 / ARTWORK & 3D PREVIEW</button>
              <span>AUTOSAVED LOCALLY</span>
            </nav>

            {workspace === 'tracks' ? (
              <div className="studio-grid studio-track-grid">
                <section className="track-browser">
                  <header><span>YOUR LIBRARY</span><span>{libraryTrackCount} TRACKS</span><button className="batch-add-tracks" disabled={!selectedTrackIds.size} onClick={addSelectedTracks}><Plus size={11} /> Add selected + auto-flow ({selectedTrackIds.size})</button></header>
                  <label className="mixtape-search"><Search size={13} /><input ref={searchRef} aria-label="Search mixtape library" type="search" value={libraryQuery} placeholder="Find a song, artist, or album" onChange={(event) => setLibraryQuery(event.target.value)} /><kbd>/</kbd></label>
                  {!albums.length ? <div className="inline-library-empty"><p>Add music before recording this tape.</p><button onClick={() => void onAddFolders()}>Add music folder</button></div> : null}
                  {visibleAlbums.map(({ album, tracks }) => (
                    <details key={album.id} open={album.id === activeTape.sourceAlbumId}>
                      <summary>{album.artist} — {album.title}</summary>
                      {tracks.map((track) => (
                        <div className="library-mix-track" key={track.id} draggable={track.available} onDragStart={(event) => { event.dataTransfer.effectAllowed = 'copyMove'; event.dataTransfer.setData('application/x-tape-track', JSON.stringify({ kind: 'library', trackId: track.id })) }}>
                          <input type="checkbox" aria-label={`Select ${track.title} for batch add`} checked={selectedTrackIds.has(track.id)} disabled={!track.available} onChange={(event) => setSelectedTrackIds((current) => { const next = new Set(current); if (event.target.checked) next.add(track.id); else next.delete(track.id); return next })} /><GripVertical className="drag-grip" size={12} aria-hidden="true" /><span>{track.title}</span><time>{formatDuration(track.durationMs)}</time>
                          <button aria-label={`Add ${track.title} to Side A`} disabled={!track.available} title={track.available ? undefined : 'Locate the missing source from its album case first'} onClick={() => addTrack(track, 'A')}><Plus size={11} /> A</button>
                          <button aria-label={`Add ${track.title} to Side B`} disabled={!track.available} title={track.available ? undefined : 'Locate the missing source from its album case first'} onClick={() => addTrack(track, 'B')}><Plus size={11} /> B</button>
                        </div>
                      ))}
                    </details>
                  ))}
                  {albums.length && !visibleAlbums.length ? <p className="mixtape-no-results">No library tracks match “{libraryQuery}”.</p> : null}
                </section>

                <section className="mixtape-layout">
                  <header><div><span>SEQUENCE</span><strong>{activeTape.profileId}</strong></div><span className="sequence-actions"><button aria-label="Undo track arrangement" onClick={() => undoTracks(activeTape.id)} disabled={!activeHistory?.past.length}><Undo2 size={13} /> Undo</button><button aria-label="Redo track arrangement" onClick={() => redoTracks(activeTape.id)} disabled={!activeHistory?.future.length}><Redo2 size={13} /> Redo</button><button onClick={() => { if (!reflowTracks(activeTape.id)) setCapacityMessage('This sequence cannot fit on the selected tape without cutting a song.') }} disabled={!activeTape.sides.A.length && !activeTape.sides.B.length}><Disc3 size={13} /> Auto-flow</button><button onClick={() => clearTracks(activeTape.id)} disabled={!activeTape.sides.A.length && !activeTape.sides.B.length}><RotateCcw size={14} /> Clear</button></span></header>
                  {capacityMessage ? <div className="capacity-warning" role="alert">{capacityMessage}</div> : null}
                  {(['A', 'B'] as const).map((side) => {
                    const used = sideDuration(activeTape.sides[side])
                    const capacity = sideCapacity(activeTape.profileId)
                    return (
                      <div className="mix-side" key={side} data-side={side}>
                        <div className="mix-side-heading"><strong>SIDE {side}</strong><span>{formatDuration(used)} / {formatDuration(capacity)}</span></div>
                        <div className="mix-capacity"><i style={{ width: `${Math.min(100, used / capacity * 100)}%` }} /></div>
                        {activeTape.sides[side].map((track, index) => {
                          const source = libraryTrackById.get(track.trackId)
                          const missing = !source?.available
                          const targetKey = `${side}:${index}`
                          return <Fragment key={`${track.trackId}-${index}`}>
                            <div className={`mix-drop-slot${dropTarget === targetKey ? ' is-target' : ''}`} data-drop-side={side} data-drop-index={index} onDragEnter={() => setDropTarget(targetKey)} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }} onDrop={(event) => dropAt(event, side, index)}><span>INSERT {String(index + 1).padStart(2, '0')}</span></div>
                            <div className={`mix-track${missing ? ' is-missing' : ''}`} draggable onDragStart={(event) => { event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('application/x-tape-track', JSON.stringify({ kind: 'arranged', side, index })) }} onDragEnd={() => setDropTarget(null)}>
                              <GripVertical className="drag-grip" size={13} aria-hidden="true" /><span className="mix-track-copy"><b>{String(index + 1).padStart(2, '0')}</b>{track.title}<small>{missing ? 'MISSING SOURCE' : track.artist}</small></span><time>{formatDuration(track.durationMs)}</time>
                              {missing && source ? <button className="mix-locate" aria-label={`Locate mixtape source ${track.title}`} onClick={() => void onRepairTrack(track.trackId)}><RotateCcw size={11} /> Locate</button> : null}
                              <span className="mix-order"><button disabled={index === 0} aria-label={`Move ${track.title} up`} onClick={() => moveTrack(activeTape.id, side, index, -1)}><ArrowUp size={11} /></button><button disabled={index === activeTape.sides[side].length - 1} aria-label={`Move ${track.title} down`} onClick={() => moveTrack(activeTape.id, side, index, 1)}><ArrowDown size={11} /></button><button aria-label={`Move ${track.title} to Side ${side === 'A' ? 'B' : 'A'}`} onClick={() => { if (!moveTrackToSide(activeTape.id, side, index, side === 'A' ? 'B' : 'A')) setCapacityMessage(`Side ${side === 'A' ? 'B' : 'A'} has no room for that complete song.`) }}><RotateCcw size={10} /></button></span>
                              <button aria-label={`Remove ${track.title}`} onClick={() => removeTrack(activeTape.id, side, index)}><Trash2 size={12} /></button>
                            </div>
                          </Fragment>
                        })}
                        <div className={`mix-drop-slot is-tail${dropTarget === `${side}:${activeTape.sides[side].length}` ? ' is-target' : ''}`} data-drop-side={side} data-drop-index={activeTape.sides[side].length} onDragEnter={() => setDropTarget(`${side}:${activeTape.sides[side].length}`)} onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move' }} onDrop={(event) => dropAt(event, side, activeTape.sides[side].length)}><span>DROP AT END</span></div>
                        {!activeTape.sides[side].length ? <p>Blank leader · drop tracks here</p> : null}
                      </div>
                    )
                  })}
                  <div className="recording-note"><Disc3 size={20} /><span><strong>Authentic recording</strong><small>Choose a source, load this tape, press Record, then Play. High-speed dubbing is available in the deck overlay. Only library references are saved.</small></span></div>
                </section>
              </div>
            ) : (
              <ArtworkEditor tapeId={activeTape.id} title={activeTape.title} document={activeTape.artwork} onChange={(artwork) => setArtwork(activeTape.id, artwork)} />
            )}
          </section>
        )}
      </div>
    </main>
  )
}
