import { ChevronLeft, Disc3, DoorOpen, Hand, Pause, Play, RefreshCw, RotateCcw, Send, Square, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Album } from '../data/albums'
import type { AlbumAppearanceInput } from '../../../shared/library'
import { allocateAlbum, CassetteCapacityError, formatDuration } from '../domain/cassette'
import { useAudioEngine } from '../audio/AudioEngine'
import { playFoley } from '../audio/foley'
import { useTapeStore } from '../store/useTapeStore'
import { CassetteScene } from './CassetteScene'
import type { CaseViewPreset } from './CassetteScene'
import { useI18n } from '../i18n'
import { ArtworkEnrichmentPanel } from './ArtworkEnrichmentPanel'
import { AlbumCustomizer, appearanceFor } from './AlbumCustomizer'
import { cloneArtwork, DEFAULT_CRAFT_ARTWORK, type ArtworkDocument } from '../domain/mixtape'
import { CaseCraftControls, type CaseCraftTool } from './CaseCraftControls'
import { useStickerStore } from '../store/useStickerStore'

interface CaseInspectorProps {
  album: Album
  selectedVolume: number
  onSelectVolume: (volume: number) => void
  phase: 'closed' | 'open' | 'held' | 'empty'
  deckOccupied: boolean
  onAction: (action: 'BACK' | 'OPEN' | 'CLOSE' | 'TAKE_OUT' | 'RETURN' | 'INSERT') => void
  onOpenSettings: () => void
  onRepairTrack: (trackId: string) => Promise<void>
  onForgetTrack: (trackId: string) => Promise<void>
  libraryError: string | null
  onUpdateAppearance: (albumId: string, appearance: AlbumAppearanceInput) => Promise<void>
  onChooseAppearanceImage: (albumId: string) => Promise<void>
}

export function CaseInspector({ album, selectedVolume, onSelectVolume, phase, deckOccupied, onAction, onOpenSettings, onRepairTrack, onForgetTrack, onUpdateAppearance, onChooseAppearanceImage, libraryError }: CaseInspectorProps): React.JSX.Element {
  const { t } = useI18n()
  const audio = useAudioEngine()
  const allocationResult = useMemo(() => {
    try {
      return { allocations: allocateAlbum(album.tracks), incompatible: null }
    } catch (error) {
      if (error instanceof CassetteCapacityError) return { allocations: [], incompatible: error.track }
      throw error
    }
  }, [album.tracks])
  const allocation = allocationResult.allocations[selectedVolume - 1] ?? allocationResult.allocations[0]
  const trackById = useMemo(() => new Map(album.tracks.map((track) => [track.id, track])), [album.tracks])
  const [repairingTrackId, setRepairingTrackId] = useState<string | null>(null)
  const [repairError, setRepairError] = useState('')
  const [caseView, setCaseView] = useState<CaseViewPreset>('front')
  const [appearancePreview, setAppearancePreview] = useState<AlbumAppearanceInput | null>(null)
  const [craftOpen, setCraftOpen] = useState(false)
  const [craftCaseOpen, setCraftCaseOpen] = useState(true)
  const [craftDraft, setCraftDraft] = useState<ArtworkDocument>(() => cloneArtwork(album.appearance?.craft ?? DEFAULT_CRAFT_ARTWORK))
  const [craftTool, setCraftTool] = useState<CaseCraftTool>('marker')
  const [craftSurface, setCraftSurface] = useState<'jcard' | 'case-front'>('jcard')
  const [craftColor, setCraftColor] = useState('#a3462d')
  const [craftSize, setCraftSize] = useState(12)
  const [selectedCraftLayerId, setSelectedCraftLayerId] = useState<string | null>(null)
  const craftBaseline = useRef<{ document: ArtworkDocument; appearance: AlbumAppearanceInput | null } | null>(null)
  const stickers = useStickerStore((state) => state.stickers)
  useEffect(() => setAppearancePreview(null), [album.id])
  useEffect(() => { setCraftOpen(false); setCraftDraft(cloneArtwork(album.appearance?.craft ?? DEFAULT_CRAFT_ARTWORK)) }, [album.id])
  const previewAlbum = useMemo<Album>(() => appearancePreview ? {
    ...album,
    appearance: {
      ...appearancePreview,
      customImageUrl: album.appearance?.customImageUrl,
      updatedAt: album.appearance?.updatedAt ?? new Date(0).toISOString()
    }
  } : album, [album, appearancePreview])
  const act = (action: CaseInspectorProps['onAction'] extends (value: infer T) => void ? T : never, sound: 'plastic' | 'latch' = 'plastic'): void => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley(sound, state.foleyVolume)
    if (action === 'TAKE_OUT' && allocation) onSelectVolume(allocation.volume)
    onAction(action)
  }
  const updateCraft = (craft: ArtworkDocument): void => {
    setCraftDraft(craft)
    setAppearancePreview((current) => ({ ...(current ?? appearanceFor(album)), presetId: 'custom', craft }))
  }
  const cancelCraft = (): void => {
    const baseline = craftBaseline.current
    setCraftOpen(false)
    setSelectedCraftLayerId(null)
    if (baseline) {
      setCraftDraft(cloneArtwork(baseline.document))
      setAppearancePreview(baseline.appearance)
    } else setAppearancePreview(null)
    craftBaseline.current = null
  }

  return (
    <main className="inspector-view">
      <section className="inspector-stage">
        <button className="back-button" onClick={() => onAction('BACK')}>
          <ChevronLeft size={17} /> {t('case.back')}
        </button>
        <CassetteScene album={previewAlbum} isOpen={craftOpen ? craftCaseOpen : phase !== 'closed'} tapePlacement={craftOpen || !allocation ? 'absent' : phase === 'held' ? 'held' : phase === 'empty' ? 'absent' : 'case'} viewPreset={caseView} craft={craftOpen ? {
          document: craftDraft, surface: craftSurface, tool: craftTool, color: craftColor, size: craftSize, selectedLayerId: selectedCraftLayerId, stickers,
          onDocument: updateCraft, onSelect: setSelectedCraftLayerId
        } : undefined} onToggleCase={() => {
          if (craftOpen) { setCraftCaseOpen((open) => !open); return }
          if (phase === 'closed') act('OPEN', 'latch')
          if (phase === 'open') act('CLOSE', 'latch')
        }} />
        {!craftOpen ? <div className="case-view-shortcuts" role="group" aria-label={t('case.viewGroup')}>
          {(['front', 'back', 'spine'] as const).map((view) => <button key={view} aria-pressed={caseView === view} onClick={() => setCaseView(view)}>{t(view === 'front' ? 'case.front' : view === 'back' ? 'case.backView' : 'case.spine')}</button>)}
        </div> : null}
        <div className="object-caption">
          <span>{t(!allocation ? 'case.digital' : phase === 'held' ? 'case.inHand' : phase === 'open' ? 'case.openState' : phase === 'empty' ? 'case.emptyState' : 'case.closedState')}</span>
          <span>{album.catalog}</span>
        </div>
        {craftOpen ? <CaseCraftControls document={craftDraft} surface={craftSurface} tool={craftTool} color={craftColor} size={craftSize} selectedLayerId={selectedCraftLayerId} isCaseOpen={craftCaseOpen} onSurface={(surface) => { setCraftSurface(surface); setSelectedCraftLayerId(null) }} onToggleCase={() => setCraftCaseOpen((open) => !open)} onTool={setCraftTool} onColor={setCraftColor} onSize={setCraftSize} onDocument={updateCraft} onCancel={cancelCraft} onSave={() => {
          const next = { ...(appearancePreview ?? appearanceFor(album)), presetId: 'custom' as const, craft: craftDraft }
          void onUpdateAppearance(album.id, next).then(() => { setCraftOpen(false); setSelectedCraftLayerId(null) })
        }} /> : null}
      </section>

      <aside className="inspector-copy">
        <p className="eyebrow">{album.year} · {allocation ? `${t('case.cassette', { profile: allocation.profile.id })}${allocation.volumeCount > 1 ? ` · ${t('case.volume', { volume: allocation.volume, count: allocation.volumeCount })}` : ''}` : t('case.incompatible')}</p>
        <h1>{album.title}</h1>
        <h2>{album.artist}</h2>
        <p className="liner-note">{t(allocation ? 'case.liner' : 'case.linerIncompatible')}</p>
        {allocation && allocation.volumeCount > 1 ? (
          <div className="volume-selector" role="group" aria-label={t('case.volumeGroup')}>
            {allocationResult.allocations.map((candidate) => <button key={candidate.volume} className={candidate.volume === allocation.volume ? 'active' : ''} aria-pressed={candidate.volume === allocation.volume} disabled={phase === 'held' || phase === 'empty'} onClick={() => onSelectVolume(candidate.volume)}>VOL. {candidate.volume}<small>{candidate.profile.id}</small></button>)}
          </div>
        ) : null}
        {album.tracks.some((track) => !track.available) ? <p className="missing-album-warning" role="status">{t(album.tracks.filter((track) => !track.available).length === 1 ? 'case.missingOne' : 'case.missingMany', { count: album.tracks.filter((track) => !track.available).length })}</p> : null}

        {allocation ? <div className="case-actions">
          {phase === 'closed' ? (
            <button className="primary-action" onClick={() => act('OPEN', 'latch')}>
              <DoorOpen size={18} /> {t('case.open')}
            </button>
          ) : null}
          {phase === 'open' ? (
            <>
              <button className="primary-action" onClick={() => act('TAKE_OUT')}>
                <Hand size={18} /> {t('case.takeOut')}
              </button>
              <button className="secondary-action" onClick={() => act('CLOSE', 'latch')}>
                {t('case.close')}
              </button>
            </>
          ) : null}
          {phase === 'held' ? (
            <>
              <button className="primary-action" onClick={() => act('INSERT', 'latch')} disabled={deckOccupied}>
                <Send size={18} /> {t('case.carry')}
              </button>
              <button className="secondary-action" onClick={() => act('RETURN')}>
                <RotateCcw size={17} /> {t('case.return')}
              </button>
            </>
          ) : null}
          {phase === 'empty' ? <p className="case-status-note">{t('case.loaded')}</p> : null}
          {phase === 'held' && deckOccupied ? <p className="case-status-note">{t('case.deckOccupied')}</p> : null}
        </div> : (
          <section className="digital-only-tracks" aria-label={t('case.directLabel')}>
            <header><strong>{t('case.directTitle')}</strong><span>{t('case.sideLimit')}</span></header>
            <ol>{album.tracks.map((track) => <li key={track.id}><span><Disc3 size={12} /> {track.title}</span><time>{formatDuration(track.durationMs)}</time><button disabled={!track.available || deckOccupied} aria-label={t('case.playNamed', { title: track.title })} onClick={() => { audio.setQueue([track]); void audio.play() }}><Play size={12} /> {t('case.playDirect')}</button></li>)}</ol>
            <div><button onClick={audio.pause} disabled={!audio.playing}><Pause size={12} /> {t('case.pause')}</button><button onClick={audio.stop}><Square size={11} /> {t('case.stop')}</button></div>
            {deckOccupied ? <p>{t('case.directBlocked')}</p> : null}
          </section>
        )}

        <AlbumCustomizer album={album} onSave={onUpdateAppearance} onChooseImage={onChooseAppearanceImage} onPreview={setAppearancePreview} onOpenCraft={() => {
          setCaseView('front')
          setCraftSurface('jcard')
          setCraftCaseOpen(true)
          setCraftTool('marker')
          setSelectedCraftLayerId(null)
          const craft = cloneArtwork(appearancePreview?.craft ?? album.appearance?.craft ?? DEFAULT_CRAFT_ARTWORK)
          craftBaseline.current = { document: cloneArtwork(craft), appearance: appearancePreview }
          setCraftDraft(craft)
          setCraftOpen(true)
        }} craftOverride={appearancePreview?.craft ?? album.appearance?.craft} />
        <ArtworkEnrichmentPanel album={album} onOpenSettings={onOpenSettings} />
        {allocation ? <div className="side-list">
          {allocation.sides.map((side) => (
            <section key={side.label} className="side-card">
              <header>
                <span className="side-badge">{side.label}</span>
                <span>{t('case.used', { used: formatDuration(side.usedMs), remaining: formatDuration(side.capacityMs - side.usedMs) })}</span>
              </header>
              <ol>
                {side.tracks.map((track) => {
                  const sourceTrack = trackById.get(track.id)
                  const available = sourceTrack?.available !== false
                  return <li key={track.id} className={available ? '' : 'is-missing'}>
                    <span><Disc3 size={12} /> <span>{track.title}{!available ? <small>{t('case.missingSource')}</small> : null}</span></span>
                    <span className="track-file-actions"><time>{formatDuration(track.durationMs)}</time>{!available ? <><button aria-label={t('case.locateNamed', { title: track.title })} disabled={Boolean(repairingTrackId)} onClick={() => {
                      setRepairingTrackId(track.id); setRepairError('')
                      void onRepairTrack(track.id).catch((reason: unknown) => setRepairError(reason instanceof Error ? reason.message : t('case.repairError'))).finally(() => setRepairingTrackId(null))
                    }}>{repairingTrackId === track.id ? <RefreshCw className="spin" size={11} /> : <RefreshCw size={11} />} {t('case.locate')}</button><button aria-label={t('case.forgetNamed', { title: track.title })} disabled={Boolean(repairingTrackId)} onClick={() => void onForgetTrack(track.id)}><Trash2 size={11} /></button></> : null}</span>
                  </li>
                })}
              </ol>
            </section>
          ))}
        </div> : null}
        {repairError || libraryError ? <p className="library-error" role="alert">{repairError || libraryError}</p> : null}
      </aside>
    </main>
  )
}
