import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { TapeDspSettings } from '../../../shared/audio'
import type { LibraryTrack } from '../../../shared/library'
import type { NativeAnalysisFrame, NativeTransportStatus, NativeTransportTrackInput } from '../../../shared/transport'
import { useTapeStore } from '../store/useTapeStore'

export interface AnalyserLike {
  fftSize: number
  frequencyBinCount: number
  readonly revision: number
  getFloatTimeDomainData: (target: Float32Array<ArrayBuffer>) => void
  getByteFrequencyData: (target: Uint8Array<ArrayBuffer>) => void
}

export interface AudioOutputDevice {
  deviceId: string
  label: string
}

interface AudioStatus {
  currentTrack: LibraryTrack | null
  currentTimeMs: number
  durationMs: number
  playing: boolean
  error: string | null
  sequenceEnded: number
}

interface AudioEngineValue extends AudioStatus {
  analyser: AnalyserLike
  leftAnalyser: AnalyserLike
  rightAnalyser: AnalyserLike
  setQueue: (tracks: LibraryTrack[]) => void
  play: () => Promise<boolean>
  pause: () => void
  stop: () => void
  seekBy: (milliseconds: number) => void
  nextTrack: () => void
  previousTrack: () => void
  setVolume: (volume: number) => void
  setBalance: (balance: number) => void
  tapeDsp: TapeDspSettings | null
  setTapeDsp: (settings: TapeDspSettings | null) => void
  outputDevices: AudioOutputDevice[]
  outputDeviceId: string
  outputDeviceError: string | null
  refreshOutputDevices: () => Promise<void>
  setOutputDevice: (deviceId: string) => Promise<boolean>
}

const INITIAL_ANALYSIS: NativeAnalysisFrame = {
  waveform: Array(2048).fill(0),
  leftWaveform: Array(2048).fill(0),
  rightWaveform: Array(2048).fill(0),
  spectrum: Array(96).fill(0),
  leftRms: 0,
  rightRms: 0,
  leftPeak: 0,
  rightPeak: 0,
  stereoPhase: 0
}

const INITIAL_STATUS: AudioStatus = {
  currentTrack: null,
  currentTimeMs: 0,
  durationMs: 0,
  playing: false,
  error: null,
  sequenceEnded: 0
}

class NativeAnalyser implements AnalyserLike {
  readonly fftSize: number
  readonly frequencyBinCount: number
  private frame: NativeAnalysisFrame = INITIAL_ANALYSIS
  private frameRevision = 0

  get revision(): number { return this.frameRevision }

  constructor(private readonly channel: 'mono' | 'left' | 'right', fftSize: number) {
    this.fftSize = fftSize
    this.frequencyBinCount = fftSize / 2
  }

  update(frame: NativeAnalysisFrame): void { this.frame = frame; this.frameRevision += 1 }

  getFloatTimeDomainData(target: Float32Array<ArrayBuffer>): void {
    const source = this.channel === 'left' ? this.frame.leftWaveform : this.channel === 'right' ? this.frame.rightWaveform : this.frame.waveform
    if (!source.length) { target.fill(0); return }
    for (let index = 0; index < target.length; index += 1) {
      target[index] = source[Math.min(source.length - 1, Math.floor(index / Math.max(1, target.length - 1) * (source.length - 1)))] ?? 0
    }
  }

  getByteFrequencyData(target: Uint8Array<ArrayBuffer>): void {
    const source = this.frame.spectrum
    if (!source.length) { target.fill(0); return }
    for (let index = 0; index < target.length; index += 1) {
      const sourcePosition = index / Math.max(1, target.length - 1) * (source.length - 1)
      const lower = Math.floor(sourcePosition)
      const upper = Math.min(source.length - 1, lower + 1)
      const mix = sourcePosition - lower
      const value = (source[lower] ?? 0) * (1 - mix) + (source[upper] ?? 0) * mix
      target[index] = Math.round(Math.max(0, Math.min(1, value)) * 255)
    }
  }
}

const AudioEngineContext = createContext<AudioEngineValue | null>(null)

function transportApi(): NonNullable<Window['tapeDesktop']> {
  if (!window.tapeDesktop) throw new Error('The native desktop transport is unavailable.')
  return window.tapeDesktop
}

export function AudioEngineProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const passiveNativeObserver = useRef(new URLSearchParams(window.location.search).get('surface') === 'visualizer').current
  const queueRef = useRef<LibraryTrack[]>([])
  const dspSettingsRef = useRef<TapeDspSettings | null>(null)
  const volumeRef = useRef(useTapeStore.getState().playbackVolume)
  const balanceRef = useRef(useTapeStore.getState().playbackBalance)
  const statusRef = useRef<AudioStatus>(INITIAL_STATUS)
  const configureGeneration = useRef(0)
  const configurePromise = useRef<Promise<void>>(Promise.resolve())
  const lastUiUpdate = useRef(0)
  const pollActive = useRef(false)
  const recoveryActive = useRef(false)
  const resumeAfterRecovery = useRef(false)
  const desiredPlaying = useRef(false)
  const monoAnalyser = useRef(new NativeAnalyser('mono', 2048)).current
  const leftAnalyser = useRef(new NativeAnalyser('left', 1024)).current
  const rightAnalyser = useRef(new NativeAnalyser('right', 1024)).current
  const [status, setStatus] = useState<AudioStatus>(INITIAL_STATUS)
  const [tapeDsp, setTapeDspState] = useState<TapeDspSettings | null>(null)
  const outputDeviceId = useTapeStore((state) => state.outputDeviceId)
  const [outputDevices, setOutputDevices] = useState<AudioOutputDevice[]>([{ deviceId: 'default', label: 'System default' }])
  const [outputDeviceError, setOutputDeviceError] = useState<string | null>(null)

  const applyNativeStatus = useCallback((native: NativeTransportStatus, force = false): void => {
    monoAnalyser.update(native.analysis)
    leftAnalyser.update(native.analysis)
    rightAnalyser.update(native.analysis)
    const preferredOutput = useTapeStore.getState().outputDeviceId
    if (preferredOutput !== native.outputDeviceId) {
      useTapeStore.getState().setOutputDeviceId(native.outputDeviceId)
      if (preferredOutput !== 'default' && native.outputDeviceId === 'default') setOutputDeviceError('The selected output disconnected. Playback returned to the system default.')
    }
    const currentTrack = queueRef.current.find((track) => track.id === native.currentTrackId) ?? queueRef.current[native.currentIndex] ?? null
    const next: AudioStatus = {
      currentTrack,
      currentTimeMs: native.positionMs,
      durationMs: native.durationMs || currentTrack?.durationMs || 0,
      playing: native.phase === 'playing',
      error: null,
      sequenceEnded: native.queueEndedSequence
    }
    const previous = statusRef.current
    statusRef.current = next
    const now = performance.now()
    if (force || now - lastUiUpdate.current >= 80 || previous.currentTrack?.id !== next.currentTrack?.id || previous.playing !== next.playing || previous.sequenceEnded !== next.sequenceEnded) {
      lastUiUpdate.current = now
      setStatus(next)
    }
  }, [leftAnalyser, monoAnalyser, rightAnalyser])

  const reportError = useCallback((reason: unknown): void => {
    if (statusRef.current.playing) resumeAfterRecovery.current = true
    const message = reason instanceof Error ? reason.message : 'Native audio transport failed.'
    statusRef.current = { ...statusRef.current, playing: false, error: message }
    setStatus(statusRef.current)
  }, [])

  const nativeQueue = useCallback((): NativeTransportTrackInput[] => queueRef.current.map((track) => ({ id: track.id, ...(dspSettingsRef.current ? { dsp: dspSettingsRef.current } : {}) })), [])

  const configure = useCallback(async (startIndex: number, positionMs = 0, resume = false): Promise<void> => {
    if (!queueRef.current.length) return
    const generation = ++configureGeneration.current
    try {
      const api = transportApi()
      let native = await api.configureTransport(nativeQueue(), startIndex)
      if (generation !== configureGeneration.current) return
      await api.setTransportGain(volumeRef.current, balanceRef.current)
      if (positionMs > 0) native = await api.seekTransport(positionMs)
      if (resume) native = await api.playTransport()
      if (generation === configureGeneration.current) applyNativeStatus(native, true)
    } catch (reason) {
      if (generation === configureGeneration.current) reportError(reason)
    }
  }, [applyNativeStatus, nativeQueue, reportError])

  const setQueue = useCallback((tracks: LibraryTrack[]): void => {
    const previousIds = queueRef.current.map((track) => track.id).join('|')
    const nextIds = tracks.map((track) => track.id).join('|')
    if (previousIds === nextIds) return
    desiredPlaying.current = false
    resumeAfterRecovery.current = false
    queueRef.current = tracks
    const firstTrack = tracks[0] ?? null
    const next = { ...statusRef.current, currentTrack: firstTrack, currentTimeMs: 0, durationMs: firstTrack?.durationMs ?? 0, playing: false, error: null }
    statusRef.current = next
    setStatus(next)
    if (tracks.length) configurePromise.current = configure(0)
  }, [configure])

  const play = useCallback(async (): Promise<boolean> => {
    if (!queueRef.current.length) return false
    desiredPlaying.current = true
    try {
      await configurePromise.current
      const native = await transportApi().playTransport()
      applyNativeStatus(native, true)
      return native.phase === 'playing'
    } catch (reason) {
      reportError(reason)
      return false
    }
  }, [applyNativeStatus, reportError])

  const pause = useCallback((): void => {
    desiredPlaying.current = false
    resumeAfterRecovery.current = false
    statusRef.current = { ...statusRef.current, playing: false }
    setStatus(statusRef.current)
    void transportApi().pauseTransport().then((native) => applyNativeStatus(native, true)).catch(reportError)
  }, [applyNativeStatus, reportError])

  const stop = useCallback((): void => {
    desiredPlaying.current = false
    resumeAfterRecovery.current = false
    statusRef.current = { ...statusRef.current, playing: false, currentTimeMs: 0 }
    setStatus(statusRef.current)
    void transportApi().stopTransport().then((native) => applyNativeStatus(native, true)).catch(reportError)
  }, [applyNativeStatus, reportError])

  const seekBy = useCallback((milliseconds: number): void => {
    const target = Math.max(0, Math.min(statusRef.current.durationMs, statusRef.current.currentTimeMs + milliseconds))
    void transportApi().seekTransport(target).then((native) => applyNativeStatus(native, true)).catch(reportError)
  }, [applyNativeStatus, reportError])

  const selectTrack = useCallback((offset: number): void => {
    const currentIndex = Math.max(0, queueRef.current.findIndex((track) => track.id === statusRef.current.currentTrack?.id))
    const nextIndex = Math.max(0, Math.min(queueRef.current.length - 1, currentIndex + offset))
    if (nextIndex === currentIndex) return
    void transportApi().selectTransportTrack(nextIndex)
      .then(async (native) => desiredPlaying.current ? transportApi().playTransport() : native)
      .then((native) => applyNativeStatus(native, true))
      .catch(reportError)
  }, [applyNativeStatus, reportError])

  const nextTrack = useCallback(() => selectTrack(1), [selectTrack])
  const previousTrack = useCallback(() => {
    if (statusRef.current.currentTimeMs > 3_000) {
      void transportApi().seekTransport(0).then((native) => applyNativeStatus(native, true)).catch(reportError)
      return
    }
    selectTrack(-1)
  }, [applyNativeStatus, reportError, selectTrack])

  const setVolume = useCallback((volume: number): void => {
    volumeRef.current = Math.max(0, Math.min(1, volume))
    void transportApi().setTransportGain(volumeRef.current, balanceRef.current).catch(reportError)
  }, [reportError])

  const setBalance = useCallback((balance: number): void => {
    balanceRef.current = Math.max(-1, Math.min(1, balance))
    void transportApi().setTransportGain(volumeRef.current, balanceRef.current).catch(reportError)
  }, [reportError])

  const setTapeDsp = useCallback((settings: TapeDspSettings | null): void => {
    if (JSON.stringify(dspSettingsRef.current) === JSON.stringify(settings)) return
    const position = statusRef.current.currentTimeMs
    const resume = desiredPlaying.current
    const currentIndex = Math.max(0, queueRef.current.findIndex((track) => track.id === statusRef.current.currentTrack?.id))
    dspSettingsRef.current = settings
    setTapeDspState(settings)
    if (queueRef.current.length) configurePromise.current = configure(currentIndex, position, resume)
  }, [configure])

  const refreshOutputDevices = useCallback(async (): Promise<void> => {
    try {
      const result = await transportApi().listOutputDevices()
      setOutputDevices(result.devices.map((device) => ({ deviceId: device.id, label: device.label })))
      const preferred = useTapeStore.getState().outputDeviceId
      if (preferred !== 'default' && !result.devices.some((device) => device.id === preferred)) {
        useTapeStore.getState().setOutputDeviceId('default')
        await transportApi().selectOutputDevice('default')
        setOutputDeviceError('The selected output disconnected. Playback returned to the system default.')
      }
    } catch (reason) {
      setOutputDeviceError(reason instanceof Error ? reason.message : 'Could not enumerate native audio outputs.')
    }
  }, [])

  const setOutputDevice = useCallback(async (deviceId: string): Promise<boolean> => {
    try {
      const native = await transportApi().selectOutputDevice(deviceId)
      useTapeStore.getState().setOutputDeviceId(deviceId)
      setOutputDeviceError(null)
      applyNativeStatus(native, true)
      return true
    } catch (reason) {
      setOutputDeviceError(reason instanceof Error ? reason.message : 'Could not switch native audio output.')
      return false
    }
  }, [applyNativeStatus])

  useEffect(() => {
    void refreshOutputDevices().then(async () => {
      const preferred = useTapeStore.getState().outputDeviceId
      if (preferred !== 'default') await setOutputDevice(preferred)
    })
    const timer = window.setInterval(() => {
      if ((!queueRef.current.length && !passiveNativeObserver) || pollActive.current) return
      pollActive.current = true
      void transportApi().getTransportStatus()
        .then((native) => {
          const resume = desiredPlaying.current || resumeAfterRecovery.current
          const needsQueueRecovery = native.phase === 'empty'
          const needsPlaybackRecovery = resume && ['ready', 'paused', 'stopped'].includes(native.phase)
          if ((needsQueueRecovery || needsPlaybackRecovery) && queueRef.current.length && !recoveryActive.current) {
            recoveryActive.current = true
            const currentIndex = Math.max(0, queueRef.current.findIndex((track) => track.id === statusRef.current.currentTrack?.id))
            resumeAfterRecovery.current = false
            return configure(currentIndex, statusRef.current.currentTimeMs, resume).finally(() => { recoveryActive.current = false })
          }
          applyNativeStatus(native)
        })
        .catch(reportError)
        .finally(() => { pollActive.current = false })
    }, 33)
    return () => window.clearInterval(timer)
  }, [applyNativeStatus, configure, passiveNativeObserver, refreshOutputDevices, reportError, setOutputDevice])

  const value = useMemo<AudioEngineValue>(() => ({
    ...status,
    analyser: monoAnalyser,
    leftAnalyser,
    rightAnalyser,
    tapeDsp,
    setQueue,
    play,
    pause,
    stop,
    seekBy,
    nextTrack,
    previousTrack,
    setVolume,
    setBalance,
    setTapeDsp,
    outputDevices,
    outputDeviceId,
    outputDeviceError,
    refreshOutputDevices,
    setOutputDevice
  }), [status, monoAnalyser, leftAnalyser, rightAnalyser, tapeDsp, setQueue, play, pause, stop, seekBy, nextTrack, previousTrack, setVolume, setBalance, setTapeDsp, outputDevices, outputDeviceId, outputDeviceError, refreshOutputDevices, setOutputDevice])

  return <AudioEngineContext.Provider value={value}>{children}</AudioEngineContext.Provider>
}

export function useAudioEngine(): AudioEngineValue {
  const value = useContext(AudioEngineContext)
  if (!value) throw new Error('useAudioEngine must be used inside AudioEngineProvider')
  return value
}
