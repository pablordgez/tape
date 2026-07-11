import { BookmarkCheck, ImagePlus, Paintbrush, PenLine, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { AlbumAppearanceInput, LibraryAlbum } from '../../../shared/library'
import { useI18n } from '../i18n'
import { useTapeStore } from '../store/useTapeStore'
import { DEFAULT_CRAFT_ARTWORK } from '../domain/mixtape'
import { ArtworkEditor } from './ArtworkEditor'

interface AlbumCustomizerProps {
  album: LibraryAlbum
  onSave: (albumId: string, appearance: AlbumAppearanceInput) => Promise<void>
  onChooseImage: (albumId: string) => Promise<void>
  onPreview: (appearance: AlbumAppearanceInput) => void
}

const PRESETS: Record<'archive' | 'smoke' | 'signal', Omit<AlbumAppearanceInput, 'presetId'>> = {
  archive: { primaryColor: '#6e3f2a', secondaryColor: '#b88b54', paperColor: '#e5d7b7', imageMode: 'behind-text', typography: 'editorial', wear: 0.28 },
  smoke: { primaryColor: '#242622', secondaryColor: '#686c65', paperColor: '#d4d0c5', imageMode: 'artwork', typography: 'mono', wear: 0.08 },
  signal: { primaryColor: '#d65f32', secondaryColor: '#263f55', paperColor: '#f1d766', imageMode: 'full-bleed', typography: 'mono', wear: 0.16 }
}

function editableColor(value: string, fallback: string): string {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value
  const short = value.match(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/i)
  if (short) return `#${short.slice(1).map((part) => `${part}${part}`).join('')}`
  const hsl = value.match(/^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/i)
  if (!hsl) return fallback
  const hue = (Number(hsl[1]) % 360) / 30
  const saturation = Number(hsl[2]) / 100
  const lightness = Number(hsl[3]) / 100
  const channel = (offset: number): number => {
    const wave = (offset + hue) % 12
    return lightness - saturation * Math.min(lightness, 1 - lightness) * Math.max(-1, Math.min(wave - 3, 9 - wave, 1))
  }
  return `#${[channel(0), channel(8), channel(4)].map((component) => Math.round(component * 255).toString(16).padStart(2, '0')).join('')}`
}

function appearanceFor(album: LibraryAlbum): AlbumAppearanceInput {
  return album.appearance ?? {
    presetId: 'custom', primaryColor: editableColor(album.palette[0], '#6e3f2a'), secondaryColor: editableColor(album.palette[1], '#242622'), paperColor: editableColor(album.palette[2], '#e5d7b7'),
    imageMode: 'artwork', typography: 'editorial', wear: 0
  }
}

export function AlbumCustomizer({ album, onSave, onChooseImage, onPreview }: AlbumCustomizerProps): React.JSX.Element {
  const { t } = useI18n()
  const [draft, setDraft] = useState<AlbumAppearanceInput>(() => appearanceFor(album))
  const [saving, setSaving] = useState(false)
  const savedCasePreset = useTapeStore((state) => state.savedCasePreset)
  const saveCasePreset = useTapeStore((state) => state.saveCasePreset)
  useEffect(() => setDraft(appearanceFor(album)), [album])
  useEffect(() => onPreview(draft), [draft, onPreview])

  const update = <K extends keyof AlbumAppearanceInput>(key: K, value: AlbumAppearanceInput[K]): void => {
    setDraft((current) => ({ ...current, presetId: 'custom', [key]: value }))
  }
  const save = async (): Promise<void> => {
    setSaving(true)
    try { await onSave(album.id, draft) } finally { setSaving(false) }
  }

  return (
    <details className="album-customizer">
      <summary><Paintbrush size={15} /><span><strong>{t('customizer.title')}</strong><small>{t('customizer.detail')}</small></span></summary>
      <div className="customizer-body">
        <div className="appearance-presets" aria-label={t('customizer.presets')}>
          {Object.entries(PRESETS).map(([id, preset]) => (
            <button key={id} className={draft.presetId === id ? 'active' : ''} onClick={() => setDraft((current) => ({ presetId: id as keyof typeof PRESETS, ...preset, craft: current.craft }))}>
              <i style={{ background: `linear-gradient(135deg, ${preset.primaryColor}, ${preset.secondaryColor})` }} />{t(`customizer.preset.${id}` as 'customizer.preset.archive' | 'customizer.preset.smoke' | 'customizer.preset.signal')}
            </button>
          ))}
        </div>
        <div className="customizer-preset-actions">
          <button onClick={() => saveCasePreset(draft)}><Save size={13} /> {t('customizer.savePreset')}</button>
          <button disabled={!savedCasePreset} onClick={() => { if (savedCasePreset) setDraft((current) => ({ presetId: 'custom', ...savedCasePreset, craft: current.craft })) }}><BookmarkCheck size={13} /> {t('customizer.applyPreset')}</button>
        </div>
        <div className="appearance-colors">
          <label>{t('customizer.shell')} <input aria-label={t('customizer.shellColor')} type="color" value={draft.primaryColor} onChange={(event) => update('primaryColor', event.target.value)} /></label>
          <label>{t('customizer.trim')} <input aria-label={t('customizer.trimColor')} type="color" value={draft.secondaryColor} onChange={(event) => update('secondaryColor', event.target.value)} /></label>
          <label>{t('customizer.paper')} <input aria-label={t('customizer.paperColor')} type="color" value={draft.paperColor} onChange={(event) => update('paperColor', event.target.value)} /></label>
        </div>
        <label className="customizer-field"><span>{t('customizer.imageLayout')}</span><select aria-label={t('customizer.imageLayout')} value={draft.imageMode} onChange={(event) => update('imageMode', event.target.value as AlbumAppearanceInput['imageMode'])}><option value="artwork">{t('customizer.layout.artwork')}</option><option value="fit">{t('customizer.layout.fit')}</option><option value="behind-text">{t('customizer.layout.behindText')}</option><option value="full-bleed">{t('customizer.layout.fullBleed')}</option><option value="bordered">{t('customizer.layout.bordered')}</option><option value="none">{t('customizer.layout.none')}</option></select></label>
        <label className="customizer-field"><span>{t('customizer.typography')}</span><select aria-label={t('customizer.typography')} value={draft.typography} onChange={(event) => update('typography', event.target.value as AlbumAppearanceInput['typography'])}><option value="editorial">{t('customizer.type.editorial')}</option><option value="mono">{t('customizer.type.mono')}</option></select></label>
        <label className="customizer-field"><span>{t('customizer.wear')}</span><input aria-label={t('customizer.wear')} type="range" min="0" max="100" value={Math.round(draft.wear * 100)} onChange={(event) => update('wear', Number(event.target.value) / 100)} /><output>{Math.round(draft.wear * 100)}%</output></label>
        <div className="customizer-actions">
          <button onClick={() => void onChooseImage(album.id)}><ImagePlus size={14} /> {t('customizer.choosePhoto')}</button>
          <button className="primary-action" disabled={saving} onClick={() => void save()}>{t(saving ? 'customizer.saving' : 'customizer.apply')}</button>
        </div>
        <details className="craft-customizer">
          <summary><PenLine size={14} /><span><strong>MARKER, PAPER & STICKERS</strong><small>Customize the wraparound case and both cassette labels</small></span></summary>
          <ArtworkEditor
            tapeId={`album:${album.id}`}
            title={album.title}
            document={draft.craft ?? DEFAULT_CRAFT_ARTWORK}
            onChange={(craft) => setDraft((current) => ({ ...current, presetId: 'custom', craft }))}
          />
        </details>
        <p>{t('customizer.privacy')}</p>
      </div>
    </details>
  )
}
