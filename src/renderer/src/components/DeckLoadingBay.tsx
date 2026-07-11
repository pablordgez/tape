import { DoorOpen, Hand } from 'lucide-react'
import { playFoley } from '../audio/foley'
import type { Album } from '../data/albums'
import { useTapeStore } from '../store/useTapeStore'
import { useI18n } from '../i18n'
import { allocateAlbum } from '../domain/cassette'
import { CassetteFace } from './CassetteFace'

interface DeckLoadingBayProps {
  album: Album
  volume?: number
  doorOpen: boolean
  onOpenDoor: () => void
  onCloseDoor: () => void
  onPlaceTape: () => void
}

export function DeckLoadingBay({ album, volume = 1, doorOpen, onOpenDoor, onCloseDoor, onPlaceTape }: DeckLoadingBayProps): React.JSX.Element {
  const { t } = useI18n()
  const foley = (kind: 'latch' | 'plastic'): void => {
    const state = useTapeStore.getState()
    if (state.foleyEnabled) playFoley(kind, state.foleyVolume)
  }
  const allocation = allocateAlbum(album.tracks)[volume - 1]

  return (
    <main className="loading-bay" data-door-state={doorOpen ? 'open' : 'closed'}>
      <header>
        <p className="eyebrow">{t('loading.held')}</p>
        <h1>{t('loading.title')}</h1>
        <p>{t('loading.detail')}</p>
      </header>

      <section className={`loading-deck${doorOpen ? ' is-open' : ''}`} aria-label={t('loading.emptyDeck')}>
        <div className="loading-slot">
          <span className="loading-spindle" /><span className="loading-head" /><span className="loading-spindle" />
          <small>{t(doorOpen ? 'loading.exposed' : 'loading.latched')}</small>
        </div>
        <div className="loading-door" aria-hidden="true"><span>TA-22</span><i /></div>
        <button
          className="handheld-cassette"
          aria-label={t('loading.placeNamed', { title: album.title })}
          disabled={!doorOpen}
          onClick={() => { foley('plastic'); onPlaceTape() }}
        >
          <CassetteFace album={album} profile={allocation?.profile.id ?? 'TAPE'} volume={volume} />
        </button>
      </section>

      <div className="loading-actions">
        {!doorOpen ? (
          <button className="primary-action" onClick={() => { foley('latch'); onOpenDoor() }}><DoorOpen size={17} /> {t('loading.open')}</button>
        ) : (
          <>
            <button className="primary-action" onClick={() => { foley('plastic'); onPlaceTape() }}><Hand size={17} /> {t('loading.place')}</button>
            <button className="secondary-action" onClick={() => { foley('latch'); onCloseDoor() }}>{t('loading.close')}</button>
          </>
        )}
      </div>
    </main>
  )
}
