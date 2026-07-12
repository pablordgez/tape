import { FastForward, Gauge, Maximize2, Pause, Play, RotateCcw, Rewind, SkipBack, SkipForward, Square, Upload, Zap } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { useAudioEngine } from '../audio/AudioEngine'
import { playFoley } from '../audio/foley'
import type { Album } from '../data/albums'
import { DEFAULT_TAPE_DSP, type TapeDspSettings } from '../../../shared/audio'
import { allocateAlbum, formatDuration } from '../domain/cassette'
import type { TapeSideLabel } from '../domain/cassette'
import { shortcutLabel, useTapeStore } from '../store/useTapeStore'
import type { DeckModel } from '../store/useTapeStore'
import { useI18n } from '../i18n'
import { LevelMeters, Oscilloscope, VuMeters } from './AudioVisualizers'
import { VisualizerWorkspace } from './VisualizerWorkspace'
import { CassetteFace } from './CassetteFace'

type TransportState = 'stopped' | 'playing' | 'paused'
type DeckEvent = 'PLAY' | 'PAUSE' | 'STOP' | 'EJECT' | 'FLIP'

const tapeTypeLabel = (type: TapeDspSettings['tapeType']): string => ({ typeI: 'Type I', typeIi: 'Type II', typeIv: 'Type IV' })[type]

interface DeckViewProps {
  album: Album
  volume?: number
  side: TapeSideLabel
  transport: TransportState
  model: DeckModel
  doorOpen: boolean
  onDoorClose: () => void
  onEvent: (event: DeckEvent) => void
  recordingTape?: {
    id: string
    title: string
    profileId: string
    usedMs: number
    capacityMs: number
    onAppendTrack: (track: Album['tracks'][number]) => boolean
  }
}

interface TransportKeyProps {
  label: string
  title?: string
  active?: boolean
  disabled?: boolean
  record?: boolean
  children: React.ReactNode
  onPress?: () => void
}

const DECK_INFO: Record<DeckModel, { eyebrow: string; name: string; mark: string; modelLine: string; well: string; power: string; footer: [string, string, string]; portable: boolean }> = {
  hifi: { eyebrow: 'Deck A / Studio transport', name: 'TA-22 Reference', mark: 'precision sound system', modelLine: 'TA-22 / STEREO CASSETTE DECK', well: 'FULL LOGIC CONTROL', power: 'QUARTZ LOCKED', footer: ['TYPE II CALIBRATION / AUTO REVERSE', '20Hz—22kHz', '3 HEAD / DIRECT DRIVE'], portable: false },
  portable: { eyebrow: 'Portable A / Personal stereo', name: 'WP-7 Field Player', mark: 'personal stereo', modelLine: 'WP-7 / AUTO STOP', well: 'ANTI-ROLL MECHANISM', power: 'BATTERY / 2×AA', footer: ['MANUAL REVERSE / AUTO STOP', '40Hz—16kHz', 'BELT DRIVE / PORTABLE'], portable: true },
  terminal: { eyebrow: 'Console 01 / Signal terminal', name: 'CT-1 Console Terminal', mark: 'signal terminal system', modelLine: 'CT-1 / CASSETTE CONSOLE', well: 'SOFT TOUCH LOGIC', power: 'LINE POWER / SYNC', footer: ['SYSTEM BUS / AUTO REVERSE', '20Hz—20kHz', 'DIRECT DRIVE / CONSOLE'], portable: false },
  cyberdeck: { eyebrow: 'Field node / Data cassette rig', name: 'CY-9 Field Rig', mark: 'mobile signal rig', modelLine: 'CY-9 / DATA CASSETTE NODE', well: 'SHOCK ISOLATED BAY', power: 'CELL PACK / 12V', footer: ['MANUAL REVERSE / FIELD MODE', '45Hz—18kHz', 'BELT DRIVE / RUGGED'], portable: true }
}

function TransportKey({ label, title, active, disabled, record, children, onPress }: TransportKeyProps): React.JSX.Element {
  const [pressed, setPressed] = useState(false)
  return (
    <button
      className={`transport-key${active ? ' is-active' : ''}${pressed ? ' is-pressed' : ''}${record ? ' record-key' : ''}`}
      data-physical-state={pressed ? 'pressed' : active ? 'latched' : 'raised'}
      aria-label={label}
      title={title ?? label}
      disabled={disabled}
      onClick={onPress}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') setPressed(true) }}
      onKeyUp={() => setPressed(false)}
      onBlur={() => setPressed(false)}
    >
      {children}
      <span>{label}</span>
    </button>
  )
}

export function DeckView({ album, volume = 1, side, transport, model, doorOpen, onDoorClose, onEvent, recordingTape }: DeckViewProps): React.JSX.Element {
  const { t } = useI18n()
  const deckInfo = DECK_INFO[model]
  const allocation = useMemo(() => allocateAlbum(album.tracks)[volume - 1], [album.tracks, volume])
  const tapeSide = allocation?.sides[side === 'A' ? 0 : 1]
  const reverseSideHasTracks = Boolean(allocation?.sides[1].tracks.length)
  const sideTracks = useMemo(() => {
    if (!tapeSide) return []
    const ids = new Set(tapeSide.tracks.map((track) => track.id))
    return album.tracks.filter((track) => ids.has(track.id) && track.available)
  }, [album.tracks, tapeSide])
  const [dspEnabled, setDspEnabled] = useState(false)
  const [dspSettings, setDspSettings] = useState<TapeDspSettings>(DEFAULT_TAPE_DSP)
  const [visualizersOpen, setVisualizersOpen] = useState(false)
  const [recordArmed, setRecordArmed] = useState(false)
  const [recordingActive, setRecordingActive] = useState(false)
  const [recordingMessage, setRecordingMessage] = useState('')
  const [sideAnnouncement, setSideAnnouncement] = useState<{ sequence: number; text: string } | null>(null)
  const [counterOffsetMs, setCounterOffsetMs] = useState(0)
  const deckSkin = useTapeStore((state) => state.deckSkin)
  const deckTrim = useTapeStore((state) => state.deckTrim)
  const deckIllumination = useTapeStore((state) => state.deckIllumination)
  const deckDecal = useTapeStore((state) => state.deckDecal)
  const deckWear = useTapeStore((state) => state.deckWear)
  const playbackVolume = useTapeStore((state) => state.playbackVolume)
  const playbackBalance = useTapeStore((state) => state.playbackBalance)
  const directionMode = useTapeStore((state) => state.directionMode)
  const visualizerMode = useTapeStore((state) => state.visualizerMode)
  const setVisualizerMode = useTapeStore((state) => state.setVisualizerMode)
  const setPlaybackVolume = useTapeStore((state) => state.setPlaybackVolume)
  const setPlaybackBalance = useTapeStore((state) => state.setPlaybackBalance)
  const setDirectionMode = useTapeStore((state) => state.setDirectionMode)
  const shortcuts = useTapeStore((state) => state.shortcuts)
  const audio = useAudioEngine()
  const currentTrackIndex = Math.max(0, sideTracks.findIndex((track) => track.id === audio.currentTrack?.id))
  const priorDurationMs = sideTracks.slice(0, currentTrackIndex).reduce((sum, track) => sum + track.durationMs, 0)
  const sideElapsedMs = Math.min(tapeSide?.usedMs ?? 0, priorDurationMs + audio.currentTimeMs)
  const counterMs = Math.max(0, sideElapsedMs - counterOffsetMs)
  const lastEndedSequence = useRef(audio.sequenceEnded)
  const autoPlayAfterFlip = useRef(false)
  const pendingRecordedTrack = useRef<{ track: Album['tracks'][number]; startedAtMs: number; positionMs: number; durationMs: number } | null>(null)
  const lastRecordingEndSequence = useRef(audio.sequenceEnded)

  useEffect(() => {
    const timeout = window.setTimeout(() => audio.setTapeDsp(dspEnabled ? dspSettings : null), 220)
    return () => window.clearTimeout(timeout)
  }, [audio.setTapeDsp, dspEnabled, dspSettings])

  useEffect(() => { audio.setVolume(playbackVolume) }, [audio.setVolume, playbackVolume])
  useEffect(() => { audio.setBalance(playbackBalance) }, [audio.setBalance, playbackBalance])
  useEffect(() => { setCounterOffsetMs(0) }, [album.id, side, volume])

  useEffect(() => {
    setRecordArmed(false)
    setRecordingActive(false)
    setRecordingMessage('')
    pendingRecordedTrack.current = null
  }, [recordingTape?.id, side])

  useEffect(() => {
    audio.setQueue(sideTracks)
    if (autoPlayAfterFlip.current && sideTracks.length) {
      autoPlayAfterFlip.current = false
      void audio.play().then((started) => {
        if (started) onEvent('PLAY')
      })
    }
  }, [album.id, side, sideTracks, volume, audio.setQueue])

  useEffect(() => {
    if (audio.sequenceEnded === lastRecordingEndSequence.current) return
    lastRecordingEndSequence.current = audio.sequenceEnded
    const pending = pendingRecordedTrack.current
    pendingRecordedTrack.current = null
    if (!recordingActive || !recordingTape || !pending || pending.startedAtMs > 300) return
    if (!recordingTape.onAppendTrack(pending.track)) {
      audio.stop()
      setRecordingActive(false)
      setRecordArmed(false)
      setRecordingMessage(`Side ${side} is full. The completed song was not added.`)
      onEvent('STOP')
    }
  }, [audio.sequenceEnded, audio.stop, onEvent, recordingActive, recordingTape, side])

  useEffect(() => {
    if (audio.sequenceEnded !== lastEndedSequence.current) {
      lastEndedSequence.current = audio.sequenceEnded
      const shouldReverse = transport === 'playing' && !deckInfo.portable && directionMode !== 'one-way' && reverseSideHasTracks && (side === 'A' || directionMode === 'repeat')
      if (shouldReverse) {
        setSideAnnouncement({ sequence: audio.sequenceEnded, text: t('status.sideEndedReverse', { side, nextSide: side === 'A' ? 'B' : 'A' }) })
        autoPlayAfterFlip.current = true
        onEvent('FLIP')
      } else if (transport === 'playing') {
        setSideAnnouncement({ sequence: audio.sequenceEnded, text: t('status.sideEndedStop', { side }) })
        onEvent('STOP')
      }
    }
  }, [audio.sequenceEnded, deckInfo.portable, directionMode, onEvent, reverseSideHasTracks, side, t, transport])

  useEffect(() => {
    if (!recordingActive || !recordingTape || !audio.currentTrack || !audio.playing) {
      if (!recordingActive) pendingRecordedTrack.current = null
      return
    }
    const pending = pendingRecordedTrack.current
    if (!pending || pending.track.id === audio.currentTrack.id) {
      pendingRecordedTrack.current = pending
        ? { ...pending, positionMs: audio.currentTimeMs, durationMs: audio.durationMs }
        : { track: audio.currentTrack, startedAtMs: audio.currentTimeMs, positionMs: audio.currentTimeMs, durationMs: audio.durationMs }
      return
    }
    const completed = pending.startedAtMs <= 300 && pending.positionMs >= Math.max(0, pending.durationMs - 300)
    pendingRecordedTrack.current = { track: audio.currentTrack, startedAtMs: audio.currentTimeMs, positionMs: audio.currentTimeMs, durationMs: audio.durationMs }
    if (completed && !recordingTape.onAppendTrack(pending.track)) {
      audio.stop()
      setRecordingActive(false)
      setRecordArmed(false)
      setRecordingMessage(`Side ${side} is full. The completed song was not added.`)
      onEvent('STOP')
    }
  }, [audio.currentTimeMs, audio.currentTrack, audio.durationMs, audio.playing, recordingActive, recordingTape, side, audio.stop, onEvent])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      const target = event.target as HTMLElement | null
      if (target?.matches('input, select, textarea, [contenteditable="true"]') || doorOpen || event.repeat) return
      const sound = (): void => { const state = useTapeStore.getState(); if (state.foleyEnabled) playFoley('button', state.foleyVolume) }
      if (event.code === shortcuts.previousTrack || event.key === 'MediaTrackPrevious') { event.preventDefault(); sound(); audio.previousTrack() }
      if (event.code === shortcuts.nextTrack || event.key === 'MediaTrackNext') { event.preventDefault(); sound(); audio.nextTrack() }
      if (event.code === shortcuts.resetCounter) { event.preventDefault(); sound(); setCounterOffsetMs(sideElapsedMs) }
      if (event.code === shortcuts.playPause || event.key === 'MediaPlayPause') {
        event.preventDefault(); sound()
        if (useTapeStore.getState().transport === 'playing') { audio.pause(); onEvent('PAUSE') }
        else void audio.play().then((started) => { if (started) onEvent('PLAY') })
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [audio, doorOpen, onEvent, shortcuts, sideElapsedMs])

  if (!allocation || !tapeSide) throw new Error('Album has no playable cassette side.')

  const press = (event: DeckEvent, sound: 'button' | 'latch' | 'motor' = 'button'): void => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley(sound, state.foleyVolume)
    onEvent(event)
  }
  const seek = (deltaMs: number): void => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley('motor', state.foleyVolume)
    audio.seekBy(deltaMs)
  }
  const play = async (): Promise<void> => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley('motor', state.foleyVolume)
    if (await audio.play()) {
      if (recordArmed && recordingTape) {
        pendingRecordedTrack.current = null
        setRecordingActive(true)
        setRecordingMessage('Recording in real time. A song is added only after it reaches its end.')
      }
      onEvent('PLAY')
    }
  }
  const pause = (): void => {
    audio.pause()
    if (recordingActive) {
      pendingRecordedTrack.current = null
      setRecordingActive(false)
      setRecordingMessage('Recording paused. The incomplete song was not added.')
    }
    press('PAUSE')
  }
  const stop = (): void => {
    audio.stop()
    if (recordingActive && pendingRecordedTrack.current) setRecordingMessage('Recording stopped. The incomplete song was not added.')
    pendingRecordedTrack.current = null
    setRecordingActive(false)
    setRecordArmed(false)
    press('STOP')
  }
  const eject = (): void => {
    audio.stop()
    setRecordingActive(false)
    setRecordArmed(false)
    press('EJECT', 'latch')
  }
  const flip = (): void => {
    audio.stop()
    setRecordingActive(false)
    setRecordArmed(false)
    press('FLIP', 'latch')
  }
  const qualityLabel = audio.currentTrack
    ? [
        audio.currentTrack.format,
        audio.currentTrack.sampleRate ? `${(audio.currentTrack.sampleRate / 1000).toFixed(audio.currentTrack.sampleRate % 1000 ? 1 : 0)} kHz` : null,
        audio.currentTrack.bitDepth ? `${audio.currentTrack.bitDepth}-bit` : null,
        audio.tapeDsp ? `native ${tapeTypeLabel(audio.tapeDsp.tapeType)} DSP` : 'native clean PCM'
      ].filter(Boolean).join(' · ')
    : 'ready'
  const toggleRecord = (): void => {
    if (!recordingTape || transport === 'playing') return
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley('button', state.foleyVolume)
    setRecordArmed((armed) => !armed)
    setRecordingMessage(recordArmed ? '' : 'Armed. Press Play to begin a non-destructive real-time recording.')
  }
  const highSpeedDub = (): void => {
    if (!recordingTape) return
    let added = 0
    for (const track of sideTracks) {
      if (!recordingTape.onAppendTrack(track)) break
      added += 1
    }
    setRecordArmed(false)
    setRecordingActive(false)
    setRecordingMessage(added === sideTracks.length
      ? `High-speed dub complete: ${added} track${added === 1 ? '' : 's'} referenced.`
      : `High-speed dub stopped at capacity after ${added} track${added === 1 ? '' : 's'}. No song was cut.`)
  }
  const changeTrack = (direction: -1 | 1): void => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley('button', state.foleyVolume)
    if (direction < 0) audio.previousTrack()
    else audio.nextTrack()
  }
  const effectiveDirectionMode = deckInfo.portable ? 'one-way' : directionMode
  const balanceLabel = Math.abs(playbackBalance) < 0.02 ? 'CENTER' : playbackBalance < 0 ? `L ${Math.round(Math.abs(playbackBalance) * 100)}` : `R ${Math.round(playbackBalance * 100)}`
  const meterLabel = model === 'hifi' ? 'VU' : model === 'terminal' ? 'PCM LEVEL' : model === 'portable' ? 'SIGNAL' : 'DATA LEVEL'

  return (
    <main className={`player-view player-${model}`} data-door-state={doorOpen ? 'open' : 'closed'} data-audio-owner="native-rust">
      <div className="sr-only" role="status" aria-live="polite" aria-atomic="true" data-side-end-status>
        {sideAnnouncement ? <span key={sideAnnouncement.sequence}>{sideAnnouncement.text}</span> : null}
      </div>
      <header className="player-heading">
        <div>
          <p className="eyebrow">{deckInfo.eyebrow}</p>
          <h1>{deckInfo.name}</h1>
        </div>
        <div className="player-heading-actions">
          <div className="signal-note">
            <span className="status-dot" /> Live audio · {qualityLabel} · real-time analysis
          </div>
          <button className="visualizer-launch" onClick={() => setVisualizersOpen(true)}>
            <Maximize2 size={15} /> Visualizers
          </button>
        </div>
      </header>

      {audio.error ? <div className="library-error" role="alert">{audio.error}</div> : null}
      <section className={`deck-shell deck-${model} deck-skin-${deckSkin}`} data-deck={model} data-deck-skin={deckSkin} data-deck-trim={deckTrim} data-deck-illumination={deckIllumination} data-deck-decal={deckDecal} data-deck-wear={Math.round(deckWear * 100)} style={{
        '--deck-trim': deckTrim === 'chrome' ? '#c8c6bd' : deckTrim === 'brass' ? '#a88b48' : '#272923',
        '--deck-light': deckIllumination === 'amber' ? '#e9954d' : deckIllumination === 'green' ? '#76bd88' : deckIllumination === 'blue' ? '#75aee1' : '#55554f',
        '--deck-wear': deckWear
      } as CSSProperties}>
        <span className="deck-wear-overlay" aria-hidden="true" />
        {deckDecal !== 'none' ? <span className={`deck-faceplate-decal decal-${deckDecal}`} aria-hidden="true">{deckDecal === 'service' ? 'CALIBRATED / TAPE LAB 84' : '⚡ SIGNAL DRIVE'}</span> : null}
        <div className="deck-topline">
          <div className="maker-mark">TAPE <small>{deckInfo.mark}</small></div>
          <div className="deck-model">{deckInfo.modelLine}</div>
        </div>

        <div className="deck-main">
          <div className="tape-well">
            <div className="deck-cassette-seat">
              <CassetteFace album={album} side={side} profile={recordingTape?.profileId ?? allocation.profile.id} volume={allocation.volume} spinning={transport === 'playing'} compact title={recordingTape?.title} artist={recordingTape ? 'HANDMADE MIXTAPE' : undefined} />
            </div>
            <div className={`well-door${doorOpen ? ' is-open' : ''}`}>
              <span className="door-reflection" aria-hidden="true" />
            </div>
            {doorOpen ? <button className="door-close-control" onClick={() => { const state = useTapeStore.getState(); if (state.foleyEnabled) playFoley('latch', state.foleyVolume); onDoorClose() }}>Close deck door</button> : null}
            <div className="well-labels"><span>{deckInfo.well}</span><span>{deckInfo.power}</span></div>
          </div>

          <div className="meter-bank">
            <div className="vu-heading"><span>LEFT</span><strong>{meterLabel}</strong><span>RIGHT</span></div>
            {model === 'hifi' ? <VuMeters playing={transport === 'playing'} /> : <LevelMeters playing={transport === 'playing'} label={meterLabel} />}
            <div className="counter-display">
              <span>SIDE {side}</span>
              <strong>{formatDuration(counterMs).padStart(5, '0')}</strong>
              <span>{transport.toUpperCase()}</span>
              <button aria-label="Reset tape counter" title="Reset tape counter" onClick={() => setCounterOffsetMs(sideElapsedMs)}>RESET</button>
            </div>
            <Oscilloscope />
          </div>
        </div>

        <div className="deck-calibration" aria-label="Deck playback calibration">
          <label className="hardware-slider volume-control"><span><small>OUTPUT</small><strong>VOLUME</strong></span><input aria-label="Playback volume" type="range" min="0" max="100" value={Math.round(playbackVolume * 100)} onChange={(event) => setPlaybackVolume(Number(event.target.value) / 100)} /><output>{Math.round(playbackVolume * 100)}</output></label>
          <label className="hardware-slider balance-control"><span><small>STEREO</small><strong>BALANCE</strong></span><input aria-label="Playback balance" type="range" min="-100" max="100" value={Math.round(playbackBalance * 100)} onChange={(event) => setPlaybackBalance(Number(event.target.value) / 100)} /><output>{balanceLabel}</output></label>
          <div className="direction-selector" role="radiogroup" aria-label="Tape direction mode">
            <span><small>DIRECTION</small><strong>{deckInfo.portable ? 'MANUAL DECK' : 'AUTO REVERSE'}</strong></span>
            {(['one-way', 'auto-reverse', 'repeat'] as const).map((mode) => <button key={mode} role="radio" aria-checked={effectiveDirectionMode === mode} disabled={deckInfo.portable && mode !== 'one-way'} onClick={() => setDirectionMode(mode)}>{mode === 'one-way' ? '→' : mode === 'auto-reverse' ? '↔' : '↻'}<small>{mode.replace('-', ' ')}</small></button>)}
          </div>
          <div className="track-jump" role="group" aria-label="Track navigation">
            <button aria-label="Previous track" title="Previous track" onClick={() => changeTrack(-1)}><SkipBack size={15} /><span>PREV</span></button>
            <button aria-label="Next track" title="Next track" onClick={() => changeTrack(1)}><SkipForward size={15} /><span>NEXT</span></button>
          </div>
        </div>

        <div className="deck-controls">
          <div className="transport-keys" role="group" aria-label="Tape transport">
            <TransportKey label="REC" record active={recordArmed || recordingActive} disabled={doorOpen || !recordingTape || transport === 'playing'} title={recordingTape ? 'Arm this blank tape; then press Play' : 'Load a handmade blank tape from Mixtape Studio'} onPress={toggleRecord}>
              <span className="record-dot" />
            </TransportKey>
            <TransportKey label="REW" disabled={doorOpen} onPress={() => seek(-10_000)}><Rewind size={17} /></TransportKey>
            <TransportKey label="PLAY" disabled={doorOpen} active={transport === 'playing'} onPress={() => void play()}><Play size={17} fill="currentColor" /></TransportKey>
            <TransportKey label="FF" disabled={doorOpen} onPress={() => seek(10_000)}><FastForward size={17} /></TransportKey>
            <TransportKey label="STOP" active={transport === 'stopped'} onPress={stop}><Square size={14} fill="currentColor" /></TransportKey>
            <TransportKey label="PAUSE" active={transport === 'paused'} disabled={doorOpen || transport !== 'playing'} onPress={pause}><Pause size={17} fill="currentColor" /></TransportKey>
            <TransportKey label="EJECT" disabled={transport !== 'stopped'} onPress={eject}><Upload size={18} /></TransportKey>
          </div>

          <button className="flip-control" disabled={doorOpen} onClick={flip} title={deckInfo.portable ? 'Portable model requires a manual side flip' : 'Change direction manually; Side A will also auto-reverse at its end'}>
            <RotateCcw size={18} />
            <span>FLIP</span>
            <strong>{side === 'A' ? 'B' : 'A'}</strong>
          </button>

          <label className="dsp-switch">
            <span>
              <small>TAPE CHARACTER</small>
              <strong>{dspEnabled ? `${tapeTypeLabel(dspSettings.tapeType).toUpperCase()} · NATIVE` : 'CLEAN · OFF'}</strong>
            </span>
            <input type="checkbox" checked={dspEnabled} onChange={(event) => {
              setDspEnabled(event.target.checked)
            }} />
            <i aria-hidden="true" />
          </label>
        </div>

        <div className={`native-dsp-panel${dspEnabled ? ' is-enabled' : ''}`} aria-label="Native cassette character controls">
          <label><span>Tape stock</span><select aria-label="Tape stock" value={dspSettings.tapeType} onChange={(event) => setDspSettings((current) => ({ ...current, tapeType: event.target.value as TapeDspSettings['tapeType'] }))}><option value="typeI">Type I / ferric</option><option value="typeIi">Type II / chrome</option><option value="typeIv">Type IV / metal</option></select></label>
          {([['saturation', 'Saturation'], ['hiss', 'Hiss'], ['wowFlutter', 'Wow / flutter'], ['headCharacter', 'Head character'], ['stereoImperfection', 'Stereo imperfection']] as const).map(([key, label]) => (
            <label key={key}><span>{label}</span><input aria-label={label} type="range" min="0" max="100" value={Math.round(dspSettings[key] * 100)} disabled={!dspEnabled} onChange={(event) => setDspSettings((current) => ({ ...current, [key]: Number(event.target.value) / 100 }))} /><output>{Math.round(dspSettings[key] * 100)}%</output></label>
          ))}
          <p>{dspEnabled ? 'Processed in real time by the native Rust output service. Visualizers analyze this post-DSP signal.' : 'Native clean bypass decodes the source directly with no intentional coloration or rewritten media.'}</p>
        </div>

        <div className="deck-footer">
          {deckInfo.footer.map((label) => <span key={label}>{label}</span>)}
        </div>
      </section>

      <aside className="player-shortcut-rail" aria-label="Keyboard controls">
        <p>Keyboard</p>
        <span><kbd>{shortcutLabel(shortcuts.playPause)}</kbd><small>Play / pause</small></span>
        <span><kbd>{shortcutLabel(shortcuts.previousTrack)}</kbd><small>Previous</small></span>
        <span><kbd>{shortcutLabel(shortcuts.nextTrack)}</kbd><small>Next</small></span>
        <span><kbd>{shortcutLabel(shortcuts.resetCounter)}</kbd><small>Reset counter</small></span>
      </aside>

      {recordingTape ? (
        <section className={`recording-overlay${recordingActive ? ' is-recording' : recordArmed ? ' is-armed' : ''}`} role="status" aria-live="polite" aria-atomic="true">
          <div className="recording-state"><span className="recording-lamp" /><strong>{recordingActive ? 'RECORDING' : recordArmed ? 'ARMED' : 'RECORD BAY READY'}</strong><small>{recordingTape.title} · Side {side}</small></div>
          <div className="recording-source"><Gauge size={17} /><span><small>SOURCE</small><strong>{album.artist} — {album.title}</strong></span></div>
          <div className="recording-remaining"><small>REMAINING</small><strong>{formatDuration(Math.max(0, recordingTape.capacityMs - recordingTape.usedMs))}</strong></div>
          <button onClick={highSpeedDub} disabled={recordingActive || transport === 'playing'}><Zap size={14} /> High-speed dub Side {side}</button>
          <p>{recordingMessage || 'Press Record + Play for real time, or dub this source side instantly.'}</p>
        </section>
      ) : null}

      <section className="now-playing-strip">
        <span>NOW PLAYING</span>
        <strong>{audio.currentTrack?.title ?? sideTracks[0]?.title ?? 'Leader'}</strong>
        <span>{album.artist}</span>
        <div className="side-progress"><i style={{ width: `${(sideElapsedMs / Math.max(1, tapeSide.usedMs)) * 100}%` }} /></div>
        <time>{formatDuration(sideElapsedMs)} / {formatDuration(tapeSide.usedMs)}</time>
      </section>
      {visualizersOpen ? (
        <VisualizerWorkspace mode={visualizerMode} onModeChange={setVisualizerMode} onClose={() => setVisualizersOpen(false)} />
      ) : null}
    </main>
  )
}
