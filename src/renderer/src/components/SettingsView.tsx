import { FileDown, Keyboard, RefreshCw, RotateCcw, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { LibraryRoot } from '../../../shared/library'
import type { UpdateStatus } from '../../../shared/update'
import { shortcutLabel, useTapeStore, type DeckCosmetics, type DeckModel, type ShortcutAction } from '../store/useTapeStore'
import { useAudioEngine } from '../audio/AudioEngine'
import { useI18n } from '../i18n'
import { APP_SKIN_DEFINITIONS } from '../theme'

interface SettingsViewProps {
  roots: LibraryRoot[]
  onRescan: () => Promise<void>
  onRemoveRoot: (rootId: string) => Promise<void>
}

const SHORTCUT_ACTIONS: readonly { action: ShortcutAction; label: string; description: string }[] = [
  { action: 'previousTrack', label: 'Previous track', description: 'Restart after three seconds, otherwise go back' },
  { action: 'playPause', label: 'Play / pause', description: 'Toggle the loaded deck transport' },
  { action: 'nextTrack', label: 'Next track', description: 'Advance without leaving the cassette side' },
  { action: 'resetCounter', label: 'Reset counter', description: 'Zero the mechanical tape counter display' }
]

const DECK_COSMETIC_PRESETS: readonly { id: string; label: string; cosmetics: DeckCosmetics }[] = [
  { id: 'studio', label: 'Studio clean', cosmetics: { skin: 'brushed-silver', trim: 'chrome', illumination: 'amber', decal: 'none', wear: 0.02 } },
  { id: 'night', label: 'Night drive', cosmetics: { skin: 'midnight', trim: 'black', illumination: 'green', decal: 'bolt', wear: 0.08 } },
  { id: 'field', label: 'Field worn', cosmetics: { skin: 'field-orange', trim: 'brass', illumination: 'amber', decal: 'service', wear: 0.34 } }
]

const DECK_MODELS: readonly { id: DeckModel; name: string; detail: string }[] = [
  { id: 'hifi', name: 'TA-22 Reference', detail: 'Full-size hi-fi deck · auto-reverse from Side A' },
  { id: 'portable', name: 'WP-7 Field Player', detail: 'Compact portable · manual side flip' },
  { id: 'terminal', name: 'CT-1 Console Terminal', detail: 'Low-profile studio terminal · auto-reverse' },
  { id: 'cyberdeck', name: 'CY-9 Field Rig', detail: 'Rugged data cassette rig · manual side flip' }
]

export function SettingsView({ roots, onRescan, onRemoveRoot }: SettingsViewProps): React.JSX.Element {
  const { t } = useI18n()
  const audio = useAudioEngine()
  const reducedMotion = useTapeStore((state) => state.reducedMotion)
  const highContrast = useTapeStore((state) => state.highContrast)
  const largeUi = useTapeStore((state) => state.largeUi)
  const lowGraphics = useTapeStore((state) => state.lowGraphics)
  const foleyEnabled = useTapeStore((state) => state.foleyEnabled)
  const foleyVolume = useTapeStore((state) => state.foleyVolume)
  const safeVisualizers = useTapeStore((state) => state.safeVisualizers)
  const locale = useTapeStore((state) => state.locale)
  const setLocale = useTapeStore((state) => state.setLocale)
  const visualizerStaticBackground = useTapeStore((state) => state.visualizerStaticBackground)
  const appSkin = useTapeStore((state) => state.appSkin)
  const setReducedMotion = useTapeStore((state) => state.setReducedMotion)
  const setHighContrast = useTapeStore((state) => state.setHighContrast)
  const setLargeUi = useTapeStore((state) => state.setLargeUi)
  const setLowGraphics = useTapeStore((state) => state.setLowGraphics)
  const setFoleyEnabled = useTapeStore((state) => state.setFoleyEnabled)
  const setFoleyVolume = useTapeStore((state) => state.setFoleyVolume)
  const setSafeVisualizers = useTapeStore((state) => state.setSafeVisualizers)
  const setVisualizerStaticBackground = useTapeStore((state) => state.setVisualizerStaticBackground)
  const setAppSkin = useTapeStore((state) => state.setAppSkin)
  const deckModel = useTapeStore((state) => state.deckModel)
  const setDeckModel = useTapeStore((state) => state.setDeckModel)
  const deckTrim = useTapeStore((state) => state.deckTrim)
  const setDeckTrim = useTapeStore((state) => state.setDeckTrim)
  const deckIllumination = useTapeStore((state) => state.deckIllumination)
  const setDeckIllumination = useTapeStore((state) => state.setDeckIllumination)
  const deckDecal = useTapeStore((state) => state.deckDecal)
  const setDeckDecal = useTapeStore((state) => state.setDeckDecal)
  const deckWear = useTapeStore((state) => state.deckWear)
  const setDeckWear = useTapeStore((state) => state.setDeckWear)
  const savedDeckPreset = useTapeStore((state) => state.savedDeckPreset)
  const applyDeckCosmetics = useTapeStore((state) => state.applyDeckCosmetics)
  const saveDeckPreset = useTapeStore((state) => state.saveDeckPreset)
  const [enrichmentEnabled, setEnrichmentEnabled] = useState(false)
  const [enrichmentLoading, setEnrichmentLoading] = useState(true)
  const [enrichmentError, setEnrichmentError] = useState('')
  const [cacheBytes, setCacheBytes] = useState(0)
  const [cacheQuotaBytes, setCacheQuotaBytes] = useState(512 * 1024 * 1024)
  const [cacheConfirm, setCacheConfirm] = useState(false)
  const [cacheBusy, setCacheBusy] = useState(false)
  const [diagnosticsStatus, setDiagnosticsStatus] = useState('')
  const [diagnosticsBusy, setDiagnosticsBusy] = useState(false)
  const shortcuts = useTapeStore((state) => state.shortcuts)
  const setShortcut = useTapeStore((state) => state.setShortcut)
  const resetShortcuts = useTapeStore((state) => state.resetShortcuts)
  const [recordingShortcut, setRecordingShortcut] = useState<ShortcutAction | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus>({ phase: 'unavailable', currentVersion: '0.0.0' })

  useEffect(() => {
    let active = true
    void window.tapeDesktop?.getEnrichmentSettings()
      .then((settings) => { if (active) setEnrichmentEnabled(settings.enabled) })
      .catch((reason: unknown) => { if (active) setEnrichmentError(reason instanceof Error ? reason.message : 'Could not load artwork settings.') })
      .finally(() => { if (active) setEnrichmentLoading(false) })
    void window.tapeDesktop?.getEnrichmentCacheInfo().then((info) => { if (active) { setCacheBytes(info.bytes); setCacheQuotaBytes(info.quotaBytes) } }).catch(() => undefined)
    void window.tapeDesktop?.getUpdateStatus().then((status) => { if (active) setUpdateStatus(status) }).catch(() => undefined)
    const unsubscribeUpdates = window.tapeDesktop?.onUpdateStatus((status) => { if (active) setUpdateStatus(status) })
    return () => { active = false; unsubscribeUpdates?.() }
  }, [])

  useEffect(() => {
    if (!recordingShortcut) return undefined
    const capture = (event: KeyboardEvent): void => {
      event.preventDefault()
      event.stopPropagation()
      if (event.key === 'Escape') { setRecordingShortcut(null); return }
      if (['Control', 'Shift', 'Alt', 'Meta', 'Tab', 'Enter'].includes(event.key)) return
      setShortcut(recordingShortcut, event.code)
      setRecordingShortcut(null)
    }
    window.addEventListener('keydown', capture, true)
    return () => window.removeEventListener('keydown', capture, true)
  }, [recordingShortcut, setShortcut])

  const changeMotion = (enabled: boolean): void => {
    setReducedMotion(enabled)
    document.documentElement.dataset.reducedMotion = enabled ? 'true' : 'false'
  }
  const changeVisualPreference = (preference: 'highContrast' | 'largeUi' | 'lowGraphics', enabled: boolean): void => {
    document.documentElement.dataset[preference] = enabled ? 'true' : 'false'
    if (preference === 'highContrast') setHighContrast(enabled)
    if (preference === 'largeUi') setLargeUi(enabled)
    if (preference === 'lowGraphics') setLowGraphics(enabled)
  }

  return (
    <main className="settings-view">
      <header><p className="eyebrow">{t('settings.eyebrow')}</p><h1>{t('settings.title')}</h1></header>
      <section className="settings-panel">
        <h2>{t('settings.language')}</h2>
        <label><span><strong>{t('settings.interfaceLanguage')}</strong><small>{t('settings.languageDetail')}</small></span><select aria-label={t('settings.interfaceLanguage')} value={locale} onChange={(event) => setLocale(event.target.value as 'en' | 'es')}><option value="en">English</option><option value="es">Español</option></select></label>
      </section>

      <section className="settings-panel">
        <h2>{t('settings.experience')}</h2>
        <label><span><strong>{t('settings.mechanical')}</strong><small>{t('settings.mechanicalDetail')}</small></span><input type="checkbox" checked={foleyEnabled} onChange={(event) => setFoleyEnabled(event.target.checked)} /></label>
        <label className="range-setting"><span><strong>{t('settings.soundLevel')}</strong><small>{t('settings.soundLevelDetail')}</small></span><input aria-label={t('settings.soundLevel')} type="range" min="0" max="100" value={Math.round(foleyVolume * 100)} disabled={!foleyEnabled} onChange={(event) => setFoleyVolume(Number(event.target.value) / 100)} /><output>{Math.round(foleyVolume * 100)}%</output></label>
        <label><span><strong>{t('settings.reducedMotion')}</strong><small>{t('settings.reducedMotionDetail')}</small></span><input type="checkbox" checked={reducedMotion} onChange={(event) => changeMotion(event.target.checked)} /></label>
        <label><span><strong>{t('settings.highContrast')}</strong><small>{t('settings.highContrastDetail')}</small></span><input type="checkbox" checked={highContrast} onChange={(event) => changeVisualPreference('highContrast', event.target.checked)} /></label>
        <label><span><strong>{t('settings.largeUi')}</strong><small>{t('settings.largeUiDetail')}</small></span><input type="checkbox" checked={largeUi} onChange={(event) => changeVisualPreference('largeUi', event.target.checked)} /></label>
        <label><span><strong>{t('settings.lowGraphics')}</strong><small>{t('settings.lowGraphicsDetail')}</small></span><input type="checkbox" checked={lowGraphics} onChange={(event) => changeVisualPreference('lowGraphics', event.target.checked)} /></label>
        <label><span><strong>{t('settings.safeVisualizers')}</strong><small>{t('settings.safeVisualizersDetail')}</small></span><input type="checkbox" checked={safeVisualizers} onChange={(event) => setSafeVisualizers(event.target.checked)} /></label>
        <label><span><strong>{t('settings.staticVisualizers')}</strong><small>{t('settings.staticVisualizersDetail')}</small></span><input type="checkbox" checked={visualizerStaticBackground} onChange={(event) => setVisualizerStaticBackground(event.target.checked)} /></label>
        <button className="replay-onboarding" onClick={() => useTapeStore.getState().startOnboarding()}><span><strong>{t('settings.replay')}</strong><small>{t('settings.replayDetail')}</small></span><span>{t('settings.start')}</span></button>
      </section>

      <section className="settings-panel app-skin-settings">
        <div className="settings-section-heading"><div><h2>Application skin</h2><p className="network-privacy-note">Changes the whole workspace: navigation, collection, cases, studio, settings, overlays, and player surroundings.</p></div></div>
        <div className="app-skin-picker" role="radiogroup" aria-label="Application skin">
          {APP_SKIN_DEFINITIONS.map((skin) => <button key={skin.id} data-app-skin={skin.id} role="radio" aria-checked={appSkin === skin.id} className={appSkin === skin.id ? 'active' : ''} onClick={() => setAppSkin(skin.id)}>
            <i aria-hidden="true"><b /></i><span><strong>{skin.name}</strong><small>{skin.detail}</small></span>
          </button>)}
        </div>
      </section>

      <section className="settings-panel playback-hardware-settings">
        <h2>{t('settings.playback')}</h2>
        <div className="output-device-setting">
          <span><strong>{t('settings.audioOutput')}</strong><small>{t('settings.audioOutputDetail')}</small></span>
          <select aria-label={t('settings.audioOutputDevice')} value={audio.outputDeviceId} onChange={(event) => { void audio.setOutputDevice(event.target.value) }}>
            {audio.outputDevices.map((device) => <option key={device.deviceId} value={device.deviceId}>{device.label}</option>)}
          </select>
          <button aria-label={t('settings.refreshOutputs')} title={t('settings.refreshOutputs')} onClick={() => void audio.refreshOutputDevices()}><RefreshCw size={14} /></button>
        </div>
        {audio.outputDeviceError ? <p className="settings-error" role="status">{audio.outputDeviceError}</p> : null}
        <div className="hardware-section-heading"><strong>Player model</strong><small>Independent from the application skin</small></div>
        <div className="deck-model-picker" role="radiogroup" aria-label={t('settings.playerModel')}>
          {DECK_MODELS.map((model) => <button key={model.id} data-deck-model={model.id} role="radio" aria-checked={deckModel === model.id} className={deckModel === model.id ? 'active' : ''} onClick={() => setDeckModel(model.id)}>
            <span className={`deck-model-drawing ${model.id}`} aria-hidden="true"><i /><i /></span>
            <span><strong>{model.name}</strong><small>{model.detail}</small></span>
          </button>)}
        </div>
        <div className="hardware-section-heading"><strong>Hardware finish</strong><small>Material, illumination, markings, and wear</small></div>
        <div className="deck-cosmetic-presets" aria-label="Deck cosmetic presets">
          {DECK_COSMETIC_PRESETS.map((preset) => <button key={preset.id} data-deck-preset={preset.id} onClick={() => applyDeckCosmetics(preset.cosmetics)}>{preset.label}</button>)}
          <button onClick={saveDeckPreset}>Save current preset</button>
          <button disabled={!savedDeckPreset} onClick={() => { if (savedDeckPreset) applyDeckCosmetics(savedDeckPreset) }}>Apply saved preset</button>
        </div>
        <div className="deck-cosmetic-controls">
          <label><span><strong>Trim material</strong><small>Hardware edging and control accents</small></span><select aria-label="Deck trim material" value={deckTrim} onChange={(event) => setDeckTrim(event.target.value as typeof deckTrim)}><option value="chrome">Chrome</option><option value="black">Black</option><option value="brass">Brass</option></select></label>
          <label><span><strong>Display illumination</strong><small>Counter, meters, and status lamp color</small></span><select aria-label="Deck display illumination" value={deckIllumination} onChange={(event) => setDeckIllumination(event.target.value as typeof deckIllumination)}><option value="amber">Amber</option><option value="green">Green</option><option value="blue">Blue</option><option value="off">Off</option></select></label>
          <label><span><strong>Faceplate decal</strong><small>Curated markings that never obscure controls</small></span><select aria-label="Deck faceplate decal" value={deckDecal} onChange={(event) => setDeckDecal(event.target.value as typeof deckDecal)}><option value="none">None</option><option value="service">Service calibration</option><option value="bolt">Signal bolt</option></select></label>
          <label className="range-setting"><span><strong>Deck wear</strong><small>Cosmetic faceplate scuffs only</small></span><input aria-label="Deck wear" type="range" min="0" max="100" value={Math.round(deckWear * 100)} onChange={(event) => setDeckWear(Number(event.target.value) / 100)} /><output>{Math.round(deckWear * 100)}%</output></label>
        </div>
      </section>

      <section className="settings-panel shortcut-settings">
        <div className="settings-section-heading"><h2>{t('settings.keyboard')}</h2><button onClick={resetShortcuts}><RotateCcw size={14} /> {t('settings.reset')}</button></div>
        <p className="network-privacy-note">{t('settings.shortcutHelp')}</p>
        <div className="shortcut-grid">
          {SHORTCUT_ACTIONS.map(({ action, label, description }) => (
            <div key={action}>
              <Keyboard size={15} />
              <span><strong>{label}</strong><small>{description}</small></span>
              <button className={recordingShortcut === action ? 'is-recording' : ''} aria-label={`Change ${label} shortcut, current ${shortcutLabel(shortcuts[action])}`} onClick={() => setRecordingShortcut(action)}>{recordingShortcut === action ? 'PRESS KEY' : shortcutLabel(shortcuts[action])}</button>
            </div>
          ))}
        </div>
        {recordingShortcut ? <p className="network-privacy-note" aria-live="polite">{t('settings.listeningKey')}</p> : null}
      </section>

      <section className="settings-panel enrichment-settings">
        <h2>{t('settings.onlineArtwork')}</h2>
        <label>
          <span><strong>MusicBrainz + Cover Art Archive</strong><small>{t('settings.artworkDetail')}</small></span>
          <input aria-label="Enable online artwork enrichment" type="checkbox" checked={enrichmentEnabled} disabled={enrichmentLoading} onChange={(event) => {
            const enabled = event.target.checked
            setEnrichmentLoading(true)
            setEnrichmentError('')
            void window.tapeDesktop?.setEnrichmentEnabled(enabled)
              .then((settings) => setEnrichmentEnabled(settings.enabled))
              .catch((reason: unknown) => setEnrichmentError(reason instanceof Error ? reason.message : 'Could not save artwork settings.'))
              .finally(() => setEnrichmentLoading(false))
          }} />
        </label>
        <p className="network-privacy-note">{t(enrichmentEnabled ? 'settings.enrichmentEnabled' : 'settings.enrichmentDisabled')}</p>
        <div className="cache-cleanup"><span><strong>{t('settings.cache')}</strong><small>{t('settings.cacheQuota', { used: (cacheBytes / 1024 / 1024).toFixed(1), quota: Math.round(cacheQuotaBytes / 1024 / 1024) })}</small></span>{cacheConfirm ? <><button disabled={cacheBusy} onClick={() => {
          setCacheBusy(true)
          void window.tapeDesktop?.clearEnrichmentCache().then((info) => { setCacheBytes(info.bytes); setCacheConfirm(false) }).catch((reason: unknown) => setEnrichmentError(reason instanceof Error ? reason.message : 'Could not clear downloaded artwork.')).finally(() => setCacheBusy(false))
        }}>{t(cacheBusy ? 'settings.clearing' : 'settings.confirmDelete')}</button><button onClick={() => setCacheConfirm(false)}>{t('settings.cancel')}</button></> : <button disabled={!cacheBytes} onClick={() => setCacheConfirm(true)}>{t('settings.deleteArt')}</button>}</div>
        {enrichmentError ? <p className="settings-error" role="alert">{enrichmentError}</p> : null}
      </section>

      <section className="settings-panel diagnostics-settings">
        <h2>{t('settings.diagnostics')}</h2>
        <p className="network-privacy-note">{t('settings.diagnosticsDetail')}</p>
        <button className="replay-onboarding" disabled={diagnosticsBusy} onClick={() => {
          setDiagnosticsBusy(true)
          setDiagnosticsStatus('')
          void window.tapeDesktop?.exportDiagnostics()
            .then((result) => setDiagnosticsStatus(result.canceled ? 'Export canceled.' : 'Diagnostic report exported.'))
            .catch((reason: unknown) => setDiagnosticsStatus(reason instanceof Error ? reason.message : 'Diagnostic export failed.'))
            .finally(() => setDiagnosticsBusy(false))
        }}>
          <span><strong><FileDown size={14} /> {t('settings.exportDiagnostics')}</strong><small>{t('settings.exportDetail')}</small></span><span>{t(diagnosticsBusy ? 'settings.working' : 'settings.export')}</span>
        </button>
        {diagnosticsStatus ? <p className="network-privacy-note" aria-live="polite">{diagnosticsStatus}</p> : null}
      </section>

      <section className="settings-panel update-settings">
        <h2>{t('settings.updates')}</h2>
        <p className="network-privacy-note">{t('settings.updatesDetail')}</p>
        <button className="replay-onboarding" disabled={['unavailable', 'checking', 'downloading'].includes(updateStatus.phase)} onClick={() => {
          if (updateStatus.phase === 'available') void window.tapeDesktop?.downloadUpdate()
          else if (updateStatus.phase === 'downloaded') void window.tapeDesktop?.installUpdate()
          else void window.tapeDesktop?.checkForUpdates()
        }}>
          <span><strong>{updateStatus.phase === 'downloaded' ? t('settings.installRestart') : updateStatus.phase === 'available' ? t('settings.downloadVersion', { version: updateStatus.availableVersion ?? 'update' }) : t('settings.checkUpdates')}</strong><small>{t('settings.currentVersion', { version: updateStatus.currentVersion })}</small></span>
          <span>{updateStatus.phase === 'checking' ? 'CHECKING' : updateStatus.phase === 'downloading' ? `${Math.round(updateStatus.progressPercent ?? 0)}%` : updateStatus.phase === 'unavailable' ? t('settings.releaseBuilds') : updateStatus.phase.toUpperCase()}</span>
        </button>
        {updateStatus.message ? <p className="network-privacy-note" role="status">{updateStatus.message}</p> : null}
      </section>

      <section className="settings-panel">
        <div className="settings-section-heading"><h2>{t('settings.musicFolders')}</h2><button onClick={() => void onRescan()}><RefreshCw size={14} /> {t('settings.rescanAll')}</button></div>
        {roots.length ? roots.map((root) => (
          <div className="settings-root" key={root.id}><span><strong>{root.name}</strong><small>{root.path}</small></span><button aria-label={t('settings.removeFolder', { name: root.name })} onClick={() => void onRemoveRoot(root.id)}><Trash2 size={14} /></button></div>
        )) : <p className="settings-empty">{t('settings.noFolders')}</p>}
      </section>
    </main>
  )
}
