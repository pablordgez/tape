import { AudioLines, CassetteTape, LibraryBig, Pause, Play, Settings2, SkipBack, SkipForward, Square } from 'lucide-react'
import { lazy, Suspense, useEffect, useMemo } from 'react'
import { CollectionView } from './components/CollectionView'
import { DeckView } from './components/DeckView'
import { DeckLoadingBay } from './components/DeckLoadingBay'
import { EmptyDeck } from './components/EmptyDeck'
import { MixtapeStudio } from './components/MixtapeStudio'
import { SettingsView } from './components/SettingsView'
import { OnboardingTour } from './components/OnboardingTour'
import { useLibrary } from './hooks/useLibrary'
import { useMixtapePersistence } from './hooks/useMixtapePersistence'
import { useAudioEngine } from './audio/AudioEngine'
import { sideCapacity, sideDuration } from './domain/mixtape'
import { formatDuration } from './domain/cassette'
import { useMixtapeStore } from './store/useMixtapeStore'
import { useTapeStore, type AppView } from './store/useTapeStore'
import { useI18n } from './i18n'

const CaseInspector = lazy(() =>
  import('./components/CaseInspector').then((module) => ({ default: module.CaseInspector }))
)

const NAV_ITEMS: readonly { view: AppView; labelKey: 'nav.collection' | 'nav.player' | 'nav.mixtape'; icon: typeof LibraryBig }[] = [
  { view: 'collection', labelKey: 'nav.collection', icon: LibraryBig },
  { view: 'player', labelKey: 'nav.player', icon: AudioLines },
  { view: 'mixtape', labelKey: 'nav.mixtape', icon: CassetteTape }
]

export default function App(): React.JSX.Element {
  useMixtapePersistence()
  const audio = useAudioEngine()
  const { locale, t } = useI18n()
  const library = useLibrary()
  const view = useTapeStore((state) => state.view)
  const inspectedAlbumId = useTapeStore((state) => state.inspectedAlbumId)
  const inspectedVolume = useTapeStore((state) => state.inspectedVolume)
  const openCaseAlbumId = useTapeStore((state) => state.openCaseAlbumId)
  const heldAlbumId = useTapeStore((state) => state.heldAlbumId)
  const heldVolume = useTapeStore((state) => state.heldVolume)
  const deckAlbumId = useTapeStore((state) => state.deckAlbumId)
  const deckVolume = useTapeStore((state) => state.deckVolume)
  const deckMixtapeId = useTapeStore((state) => state.deckMixtapeId)
  const deckDoorOpen = useTapeStore((state) => state.deckDoorOpen)
  const side = useTapeStore((state) => state.side)
  const transport = useTapeStore((state) => state.transport)
  const appSkin = useTapeStore((state) => state.appSkin)
  const deckModel = useTapeStore((state) => state.deckModel)
  const navigate = useTapeStore((state) => state.navigate)
  const inspectAlbum = useTapeStore((state) => state.inspectAlbum)
  const albumById = useMemo(
    () => new Map(library.snapshot.albums.map((album) => [album.id, album])),
    [library.snapshot.albums]
  )
  const inspectedAlbum = inspectedAlbumId ? albumById.get(inspectedAlbumId) : undefined
  const deckAlbum = deckAlbumId ? albumById.get(deckAlbumId) : undefined
  const mixtapes = useMixtapeStore((state) => state.tapes)
  const deckMixtape = deckMixtapeId ? mixtapes.find((tape) => tape.id === deckMixtapeId) : undefined
  const recordingSourceAlbum = deckMixtape?.sourceAlbumId ? albumById.get(deckMixtape.sourceAlbumId) : undefined
  const outputDeviceLabel = audio.outputDevices.find((device) => device.deviceId === audio.outputDeviceId)?.label ?? 'System default'
  const accessibilityStatus = useMemo(() => {
    if (audio.outputDeviceError) return `${t('status.device')}: ${audio.outputDeviceError}`
    if (library.snapshot.scanning) return `${t('status.scan')}: ${library.snapshot.scanProgress?.phase ?? 'discovering'}, ${library.snapshot.scanProgress?.completed ?? 0}${library.snapshot.scanProgress?.total !== undefined ? ` / ${library.snapshot.scanProgress.total}` : ''}`
    const missingCount = inspectedAlbum?.tracks.filter((track) => !track.available).length ?? 0
    if (missingCount) return `${missingCount} ${t('status.missing')}`
    if (deckDoorOpen) return t('status.deckOpen')
    if (heldAlbumId) return t('status.held')
    if (deckAlbum || deckMixtape) return `${t('status.loaded')}: ${deckAlbum?.title ?? deckMixtape?.title}, ${t('footer.side')} ${side}, ${transport}`
    return t('footer.noTape')
  }, [audio.outputDeviceError, deckAlbum, deckDoorOpen, deckMixtape, heldAlbumId, inspectedAlbum, library.snapshot.scanProgress, library.snapshot.scanning, side, t, transport])

  useEffect(() => {
    const preferences = useTapeStore.getState()
    document.documentElement.dataset.reducedMotion = preferences.reducedMotion ? 'true' : 'false'
    document.documentElement.dataset.highContrast = preferences.highContrast ? 'true' : 'false'
    document.documentElement.dataset.largeUi = preferences.largeUi ? 'true' : 'false'
    document.documentElement.dataset.lowGraphics = preferences.lowGraphics ? 'true' : 'false'
    document.documentElement.dataset.appSkin = preferences.appSkin
  }, [])

  useEffect(() => { document.documentElement.lang = locale }, [locale])
  useEffect(() => { document.documentElement.dataset.appSkin = appSkin }, [appSkin])

  const casePhase = inspectedAlbumId === heldAlbumId && inspectedVolume === heldVolume
    ? 'held'
    : inspectedAlbumId === deckAlbumId && inspectedVolume === deckVolume
      ? 'empty'
      : inspectedAlbumId === openCaseAlbumId
        ? 'open'
        : 'closed'

  const handleCaseAction = (type: 'BACK' | 'OPEN' | 'CLOSE' | 'TAKE_OUT' | 'RETURN' | 'INSERT'): void => {
    const state = useTapeStore.getState()
    if (type === 'BACK') state.navigate('collection')
    if (type === 'OPEN') state.openCase()
    if (type === 'CLOSE') state.closeCase()
    if (type === 'TAKE_OUT') state.takeOut()
    if (type === 'RETURN') state.returnToCase()
    if (type === 'INSERT') state.insertIntoDeck()
  }

  const handleDeckEvent = (type: 'PLAY' | 'PAUSE' | 'STOP' | 'EJECT' | 'FLIP'): void => {
    const state = useTapeStore.getState()
    if (type === 'PLAY') state.play()
    if (type === 'PAUSE') state.pause()
    if (type === 'STOP') state.stop()
    if (type === 'EJECT') state.eject()
    if (type === 'FLIP') state.flip()
  }

  const miniPlayPause = async (): Promise<void> => {
    const state = useTapeStore.getState()
    if (state.deckDoorOpen) return
    if (state.transport === 'playing') {
      audio.pause()
      state.pause()
      return
    }
    if (await audio.play()) state.play()
  }

  const miniStop = (): void => {
    audio.stop()
    useTapeStore.getState().stop()
  }

  return (
    <div className={`app-shell app-skin-${appSkin}`}>
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-accessibility-status>{accessibilityStatus}</div>
      <header className="masthead">
        <button className="wordmark" onClick={() => navigate('collection')} aria-label={t('app.home')}>
          <CassetteTape size={22} strokeWidth={1.6} />
          <span>TAPE</span>
          <em>LOCAL LISTENING SYSTEM</em>
        </button>
        <nav aria-label="Primary navigation">
          {NAV_ITEMS.map(({ view: navView, labelKey, icon: Icon }) => (
            <button key={navView} data-view={navView} className={view === navView || (navView === 'collection' && view === 'case') ? 'active' : ''} onClick={() => navigate(navView)}>
              <Icon size={16} /> {t(labelKey)}
              {navView === 'player' && (deckAlbum || deckMixtape) ? <i className="nav-loaded-dot" aria-label="Tape loaded" /> : null}
            </button>
          ))}
        </nav>
        <div className="masthead-status">
          <span>{library.snapshot.scanning ? t('app.scanning') : t('app.local')}</span>
          <button data-view="settings" className={view === 'settings' ? 'active' : ''} aria-label={t('app.settings')} title={t('app.settings')} onClick={() => navigate('settings')}>
            <Settings2 size={17} />
          </button>
        </div>
      </header>

      {view === 'collection' ? (
        <CollectionView
          snapshot={library.snapshot}
          error={library.error}
          onSelect={inspectAlbum}
          onAddFolders={library.addFolders}
          onRescan={library.rescan}
          onCancelScan={library.cancelScan}
          onRemoveRoot={library.removeRoot}
          onResolveGrouping={library.resolveGrouping}
        />
      ) : null}

      {view === 'case' && inspectedAlbum ? (
        <Suspense fallback={<div className="scene-loading">Preparing cassette case…</div>}>
          <CaseInspector album={inspectedAlbum} selectedVolume={inspectedVolume} onSelectVolume={(volume) => useTapeStore.getState().selectInspectedVolume(volume)} phase={casePhase} deckOccupied={Boolean(deckMixtape || deckAlbum)} onAction={handleCaseAction} onOpenSettings={() => navigate('settings')} onRepairTrack={library.repairTrack} onForgetTrack={library.forgetMissingTrack} onUpdateAppearance={library.updateAlbumAppearance} onChooseAppearanceImage={library.chooseAlbumAppearanceImage} libraryError={library.error} />
        </Suspense>
      ) : null}

      {view === 'case' && !inspectedAlbum ? <EmptyDeck kind="case" onNavigate={() => navigate('collection')} /> : null}
      {view === 'player' && deckAlbum ? (
        <DeckView album={deckAlbum} volume={deckVolume} side={side} transport={transport} model={deckModel} doorOpen={deckDoorOpen} onDoorClose={() => useTapeStore.getState().closeDeckDoor()} onEvent={handleDeckEvent} />
      ) : null}
      {view === 'player' && !deckAlbum && deckMixtape && recordingSourceAlbum ? (
        <DeckView
          album={recordingSourceAlbum}
          side={side}
          transport={transport}
          model={deckModel}
          doorOpen={deckDoorOpen}
          onDoorClose={() => useTapeStore.getState().closeDeckDoor()}
          onEvent={handleDeckEvent}
          recordingTape={{
            id: deckMixtape.id,
            title: deckMixtape.title,
            profileId: deckMixtape.profileId,
            usedMs: sideDuration(deckMixtape.sides[side]),
            capacityMs: sideCapacity(deckMixtape.profileId),
            onAppendTrack: (track) => useMixtapeStore.getState().appendTrack(deckMixtape.id, side, {
              trackId: track.id,
              title: track.title,
              artist: track.artist,
              durationMs: track.durationMs
            })
          }}
        />
      ) : null}
      {view === 'player' && !deckAlbum && !deckMixtape && heldAlbumId && albumById.get(heldAlbumId) ? (
        <DeckLoadingBay
          album={albumById.get(heldAlbumId)!}
          volume={heldVolume}
          doorOpen={deckDoorOpen}
          onOpenDoor={() => useTapeStore.getState().openDeckDoor()}
          onCloseDoor={() => useTapeStore.getState().closeDeckDoor()}
          onPlaceTape={() => useTapeStore.getState().placeHeldTape()}
        />
      ) : null}
      {view === 'player' && !deckAlbum && !heldAlbumId && (!deckMixtape || !recordingSourceAlbum) ? <EmptyDeck kind="player" onNavigate={() => navigate(deckMixtape ? 'mixtape' : 'collection')} /> : null}
      {view === 'mixtape' ? <MixtapeStudio albums={library.snapshot.albums} onAddFolders={library.addFolders} onRepairTrack={library.repairTrack} /> : null}
      {view === 'settings' ? <SettingsView roots={library.snapshot.roots} onRescan={library.rescan} onRemoveRoot={library.removeRoot} /> : null}

      <footer className="app-footer">
        <span>{t('footer.readOnly')}</span>
        <span className="footer-rule" />
        {deckAlbum || deckMixtape ? <div className="footer-mini-player" role="group" aria-label={t('footer.miniPlayer')}>
          <button aria-label={t('footer.previous')} disabled={deckDoorOpen} onClick={audio.previousTrack}><SkipBack size={12} /></button>
          <button aria-label={t(transport === 'playing' ? 'footer.pause' : 'footer.play')} disabled={deckDoorOpen} onClick={() => void miniPlayPause()}>{transport === 'playing' ? <Pause size={12} fill="currentColor" /> : <Play size={12} fill="currentColor" />}</button>
          <button aria-label={t('footer.stop')} disabled={transport === 'stopped'} onClick={miniStop}><Square size={10} fill="currentColor" /></button>
          <button aria-label={t('footer.next')} disabled={deckDoorOpen} onClick={audio.nextTrack}><SkipForward size={12} /></button>
          <button className="footer-now-playing" onClick={() => navigate('player')} aria-label={t('footer.openPlayer')}><span>{deckAlbum ? `${deckAlbum.title}${deckVolume > 1 ? ` / VOL. ${deckVolume}` : ''}` : deckMixtape?.title}</span><strong>{t('footer.side')} {side} · {formatDuration(audio.currentTimeMs)} · {t(`transport.${transport}` as 'transport.stopped' | 'transport.playing' | 'transport.paused')}</strong></button>
        </div> : <span>{t('footer.noTape')}</span>}
        <span className="footer-output" title={outputDeviceLabel}>{t('footer.output')} / {outputDeviceLabel}</span>
        <span>{window.tapeDesktop?.platform?.toUpperCase() ?? 'BROWSER PREVIEW'}</span>
      </footer>
      <OnboardingTour albumCount={library.snapshot.albums.length} onAddFolders={library.addFolders} />
    </div>
  )
}
