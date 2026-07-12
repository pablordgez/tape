import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { TapeSideLabel } from '../domain/cassette'
import type { Locale } from '../i18n'
import type { AlbumAppearanceInput } from '../../../shared/library'

export type AppView = 'collection' | 'case' | 'player' | 'mixtape' | 'settings'
export type TransportState = 'stopped' | 'playing' | 'paused'
export type DeckModel = 'hifi' | 'portable' | 'terminal' | 'cyberdeck'
export type DeckSkin = 'brushed-silver' | 'midnight' | 'field-orange' | 'black-minimal' | 'white-minimal' | 'retrofuturist' | 'black-terminal' | 'cyberdeck'
export type AppSkin = 'studio' | 'black-minimal' | 'white-minimal' | 'retrofuturist' | 'black-terminal' | 'cyberdeck'
export type DeckTrim = 'chrome' | 'black' | 'brass'
export type DeckIllumination = 'amber' | 'green' | 'blue' | 'off'
export type DeckDecal = 'none' | 'service' | 'bolt'
export interface DeckCosmetics { skin: DeckSkin; trim: DeckTrim; illumination: DeckIllumination; decal: DeckDecal; wear: number }
export type CaseAppearancePreset = Omit<AlbumAppearanceInput, 'presetId'>
export type DirectionMode = 'one-way' | 'auto-reverse' | 'repeat'
export type VisualizerMode = 'oscilloscope' | 'spectrum' | 'waterfall' | 'vectorscope' | 'classic'
export type VisualizerPalette = 'ember' | 'phosphor' | 'ice' | 'ultraviolet' | 'monochrome' | 'paper' | 'orbital' | 'field'
export type VisualizerFps = 24 | 30 | 60
export type ShortcutAction = 'previousTrack' | 'playPause' | 'nextTrack' | 'resetCounter'
export type ShortcutBindings = Record<ShortcutAction, string>

export const DEFAULT_SHORTCUTS: ShortcutBindings = {
  previousTrack: 'KeyJ',
  playPause: 'KeyK',
  nextTrack: 'KeyL',
  resetCounter: 'Digit0'
}

export function shortcutLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3)
  if (code.startsWith('Digit')) return code.slice(5)
  if (code === 'Space') return 'SPACE'
  return code.replace('Arrow', '').toUpperCase()
}

interface TapeState {
  view: AppView
  inspectedAlbumId: string | null
  inspectedVolume: number
  openCaseAlbumId: string | null
  heldAlbumId: string | null
  heldVolume: number
  deckAlbumId: string | null
  deckVolume: number
  deckMixtapeId: string | null
  deckDoorOpen: boolean
  side: TapeSideLabel
  transport: TransportState
  reducedMotion: boolean
  highContrast: boolean
  largeUi: boolean
  lowGraphics: boolean
  foleyEnabled: boolean
  foleyVolume: number
  safeVisualizers: boolean
  visualizerStaticBackground: boolean
  visualizerMode: VisualizerMode
  visualizerPalette: VisualizerPalette
  visualizerIntensity: number
  scopeZoom: number
  visualizerFps: VisualizerFps
  appSkin: AppSkin
  deckModel: DeckModel
  deckSkin: DeckSkin
  deckTrim: DeckTrim
  deckIllumination: DeckIllumination
  deckDecal: DeckDecal
  deckWear: number
  savedDeckPreset: DeckCosmetics | null
  savedCasePreset: CaseAppearancePreset | null
  playbackVolume: number
  playbackBalance: number
  directionMode: DirectionMode
  outputDeviceId: string
  shortcuts: ShortcutBindings
  onboardingComplete: boolean
  onboardingActive: boolean
  locale: Locale
  navigate: (view: AppView) => void
  inspectAlbum: (albumId: string) => void
  selectInspectedVolume: (volume: number) => void
  openCase: () => void
  closeCase: () => void
  takeOut: () => void
  returnToCase: () => void
  insertIntoDeck: () => void
  openDeckDoor: () => void
  closeDeckDoor: () => void
  placeHeldTape: () => void
  loadMixtape: (mixtapeId: string) => void
  eject: () => void
  play: () => void
  pause: () => void
  stop: () => void
  flip: () => void
  setReducedMotion: (enabled: boolean) => void
  setHighContrast: (enabled: boolean) => void
  setLargeUi: (enabled: boolean) => void
  setLowGraphics: (enabled: boolean) => void
  setFoleyEnabled: (enabled: boolean) => void
  setFoleyVolume: (volume: number) => void
  setSafeVisualizers: (enabled: boolean) => void
  setVisualizerStaticBackground: (enabled: boolean) => void
  setVisualizerMode: (mode: VisualizerMode) => void
  setVisualizerPalette: (palette: VisualizerPalette) => void
  setVisualizerIntensity: (intensity: number) => void
  setScopeZoom: (zoom: number) => void
  setVisualizerFps: (fps: VisualizerFps) => void
  setAppSkin: (skin: AppSkin) => void
  setDeckModel: (model: DeckModel) => void
  setDeckSkin: (skin: DeckSkin) => void
  setDeckTrim: (trim: DeckTrim) => void
  setDeckIllumination: (illumination: DeckIllumination) => void
  setDeckDecal: (decal: DeckDecal) => void
  setDeckWear: (wear: number) => void
  applyDeckCosmetics: (cosmetics: DeckCosmetics) => void
  saveDeckPreset: () => void
  saveCasePreset: (appearance: AlbumAppearanceInput) => void
  setPlaybackVolume: (volume: number) => void
  setPlaybackBalance: (balance: number) => void
  setDirectionMode: (mode: DirectionMode) => void
  setOutputDeviceId: (deviceId: string) => void
  setShortcut: (action: ShortcutAction, code: string) => void
  resetShortcuts: () => void
  startOnboarding: () => void
  completeOnboarding: () => void
  setLocale: (locale: Locale) => void
}

export const useTapeStore = create<TapeState>()(
  persist(
    (set) => ({
      view: 'collection',
      inspectedAlbumId: null,
      inspectedVolume: 1,
      openCaseAlbumId: null,
      heldAlbumId: null,
      heldVolume: 1,
      deckAlbumId: null,
      deckVolume: 1,
      deckMixtapeId: null,
      deckDoorOpen: false,
      side: 'A',
      transport: 'stopped',
      reducedMotion: false,
      highContrast: false,
      largeUi: false,
      lowGraphics: false,
      foleyEnabled: true,
      foleyVolume: 0.65,
      safeVisualizers: false,
      visualizerStaticBackground: false,
      visualizerMode: 'oscilloscope',
      visualizerPalette: 'ember',
      visualizerIntensity: 0.82,
      scopeZoom: 1,
      visualizerFps: 60,
      appSkin: 'studio',
      deckModel: 'hifi',
      deckSkin: 'brushed-silver',
      deckTrim: 'chrome',
      deckIllumination: 'amber',
      deckDecal: 'none',
      deckWear: 0.08,
      savedDeckPreset: null,
      savedCasePreset: null,
      playbackVolume: 0.82,
      playbackBalance: 0,
      directionMode: 'auto-reverse',
      outputDeviceId: 'default',
      shortcuts: DEFAULT_SHORTCUTS,
      onboardingComplete: false,
      onboardingActive: false,
      locale: 'en',
      navigate: (view) => set({ view }),
      inspectAlbum: (albumId) => set({ view: 'case', inspectedAlbumId: albumId, inspectedVolume: 1 }),
      selectInspectedVolume: (volume) => set({ inspectedVolume: Math.max(1, Math.floor(volume)) }),
      openCase: () => set((state) => state.inspectedAlbumId ? { openCaseAlbumId: state.inspectedAlbumId } : {}),
      closeCase: () => set({ openCaseAlbumId: null }),
      takeOut: () => set((state) => state.inspectedAlbumId ? { heldAlbumId: state.inspectedAlbumId, heldVolume: state.inspectedVolume } : {}),
      returnToCase: () => set({ heldAlbumId: null }),
      insertIntoDeck: () => set((state) => state.heldAlbumId && !state.deckAlbumId && !state.deckMixtapeId ? { view: 'player' } : {}),
      openDeckDoor: () => set((state) => state.transport === 'stopped' ? { deckDoorOpen: true } : {}),
      closeDeckDoor: () => set({ deckDoorOpen: false }),
      placeHeldTape: () => set((state) => state.deckDoorOpen && state.heldAlbumId && !state.deckAlbumId && !state.deckMixtapeId ? {
        deckAlbumId: state.heldAlbumId,
        deckVolume: state.heldVolume,
        heldAlbumId: null,
        side: 'A',
        transport: 'stopped'
      } : {}),
      loadMixtape: (deckMixtapeId) => set((state) => !state.deckAlbumId && !state.deckMixtapeId ? {
        deckMixtapeId,
        deckDoorOpen: false,
        side: 'A',
        transport: 'stopped',
        view: 'player'
      } : {}),
      eject: () => set((state) => {
        if (state.transport !== 'stopped') return {}
        if (!state.deckDoorOpen) return { deckDoorOpen: true }
        if (state.deckMixtapeId) return { deckMixtapeId: null, deckDoorOpen: false, view: 'mixtape' }
        return state.deckAlbumId ? {
          inspectedAlbumId: state.deckAlbumId,
          inspectedVolume: state.deckVolume,
          openCaseAlbumId: state.deckAlbumId,
          heldAlbumId: state.deckAlbumId,
          heldVolume: state.deckVolume,
          deckAlbumId: null,
          deckDoorOpen: true,
          view: 'player'
        } : {}
      }),
      play: () => set((state) => !state.deckDoorOpen && (state.deckAlbumId || state.deckMixtapeId) ? { transport: 'playing' } : {}),
      pause: () => set((state) => state.transport === 'playing' ? { transport: 'paused' } : {}),
      stop: () => set({ transport: 'stopped' }),
      flip: () => set((state) => state.deckDoorOpen ? {} : { side: state.side === 'A' ? 'B' : 'A', transport: 'stopped' }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setHighContrast: (highContrast) => set({ highContrast }),
      setLargeUi: (largeUi) => set({ largeUi }),
      setLowGraphics: (lowGraphics) => set({ lowGraphics }),
      setFoleyEnabled: (foleyEnabled) => set({ foleyEnabled }),
      setFoleyVolume: (foleyVolume) => set({ foleyVolume: Math.max(0, Math.min(1, foleyVolume)) }),
      setSafeVisualizers: (safeVisualizers) => set({ safeVisualizers }),
      setVisualizerStaticBackground: (visualizerStaticBackground) => set({ visualizerStaticBackground }),
      setVisualizerMode: (visualizerMode) => set({ visualizerMode }),
      setVisualizerPalette: (visualizerPalette) => set({ visualizerPalette }),
      setVisualizerIntensity: (visualizerIntensity) => set({ visualizerIntensity: Math.max(0.1, Math.min(1, visualizerIntensity)) }),
      setScopeZoom: (scopeZoom) => set({ scopeZoom: Math.max(1, Math.min(8, Math.round(scopeZoom))) }),
      setVisualizerFps: (visualizerFps) => set({ visualizerFps }),
      setAppSkin: (appSkin) => set({ appSkin }),
      setDeckModel: (deckModel) => set({ deckModel }),
      setDeckSkin: (deckSkin) => set({ deckSkin }),
      setDeckTrim: (deckTrim) => set({ deckTrim }),
      setDeckIllumination: (deckIllumination) => set({ deckIllumination }),
      setDeckDecal: (deckDecal) => set({ deckDecal }),
      setDeckWear: (deckWear) => set({ deckWear: Math.max(0, Math.min(1, deckWear)) }),
      applyDeckCosmetics: (cosmetics) => set({ deckSkin: cosmetics.skin, deckTrim: cosmetics.trim, deckIllumination: cosmetics.illumination, deckDecal: (cosmetics as Partial<DeckCosmetics>).decal ?? 'none', deckWear: Math.max(0, Math.min(1, cosmetics.wear)) }),
      saveDeckPreset: () => set((state) => ({ savedDeckPreset: { skin: state.deckSkin, trim: state.deckTrim, illumination: state.deckIllumination, decal: state.deckDecal, wear: state.deckWear } })),
      saveCasePreset: (appearance) => set({
        savedCasePreset: {
          primaryColor: appearance.primaryColor,
          secondaryColor: appearance.secondaryColor,
          paperColor: appearance.paperColor,
          imageMode: appearance.imageMode,
          typography: appearance.typography,
          wear: Math.max(0, Math.min(1, appearance.wear))
        }
      }),
      setPlaybackVolume: (playbackVolume) => set({ playbackVolume: Math.max(0, Math.min(1, playbackVolume)) }),
      setPlaybackBalance: (playbackBalance) => set({ playbackBalance: Math.max(-1, Math.min(1, playbackBalance)) }),
      setDirectionMode: (directionMode) => set({ directionMode }),
      setOutputDeviceId: (outputDeviceId) => set({ outputDeviceId: outputDeviceId.slice(0, 512) || 'default' }),
      setShortcut: (action, code) => set((state) => {
        if (!/^(Key[A-Z]|Digit[0-9]|F(?:[1-9]|1[0-2])|Arrow(?:Up|Down|Left|Right)|Space|Home|End|PageUp|PageDown)$/.test(code)) return {}
        const next = { ...state.shortcuts }
        const displaced = (Object.keys(next) as ShortcutAction[]).find((candidate) => candidate !== action && next[candidate] === code)
        if (displaced) next[displaced] = next[action]
        next[action] = code
        return { shortcuts: next }
      }),
      resetShortcuts: () => set({ shortcuts: DEFAULT_SHORTCUTS }),
      startOnboarding: () => set({ onboardingActive: true }),
      completeOnboarding: () => set({ onboardingComplete: true, onboardingActive: false }),
      setLocale: (locale) => set({ locale })
    }),
    {
      name: 'tape-preferences-v1',
      partialize: (state) => ({
        reducedMotion: state.reducedMotion,
        highContrast: state.highContrast,
        largeUi: state.largeUi,
        lowGraphics: state.lowGraphics,
        foleyEnabled: state.foleyEnabled,
        foleyVolume: state.foleyVolume,
        safeVisualizers: state.safeVisualizers,
        visualizerStaticBackground: state.visualizerStaticBackground,
        visualizerMode: state.visualizerMode,
        visualizerPalette: state.visualizerPalette,
        visualizerIntensity: state.visualizerIntensity,
        scopeZoom: state.scopeZoom,
        visualizerFps: state.visualizerFps,
        appSkin: state.appSkin,
        deckModel: state.deckModel,
        deckSkin: state.deckSkin,
        deckTrim: state.deckTrim,
        deckIllumination: state.deckIllumination,
        deckDecal: state.deckDecal,
        deckWear: state.deckWear,
        savedDeckPreset: state.savedDeckPreset,
        savedCasePreset: state.savedCasePreset,
        playbackVolume: state.playbackVolume,
        playbackBalance: state.playbackBalance,
        directionMode: state.directionMode,
        outputDeviceId: state.outputDeviceId,
        shortcuts: state.shortcuts,
        onboardingComplete: state.onboardingComplete,
        locale: state.locale
      })
    }
  )
)
