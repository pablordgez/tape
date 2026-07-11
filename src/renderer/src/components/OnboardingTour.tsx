import { CassetteTape, Check, FolderPlus, SkipForward, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTapeStore } from '../store/useTapeStore'
import { useI18n, type MessageKey } from '../i18n'

interface OnboardingTourProps {
  albumCount: number
  onAddFolders: () => Promise<void>
}

export function OnboardingTour({ albumCount, onAddFolders }: OnboardingTourProps): React.JSX.Element | null {
  const { t } = useI18n()
  const complete = useTapeStore((state) => state.onboardingComplete)
  const explicitlyActive = useTapeStore((state) => state.onboardingActive)
  const finish = useTapeStore((state) => state.completeOnboarding)
  const view = useTapeStore((state) => state.view)
  const inspectedAlbumId = useTapeStore((state) => state.inspectedAlbumId)
  const openCaseAlbumId = useTapeStore((state) => state.openCaseAlbumId)
  const heldAlbumId = useTapeStore((state) => state.heldAlbumId)
  const deckAlbumId = useTapeStore((state) => state.deckAlbumId)
  const deckMixtapeId = useTapeStore((state) => state.deckMixtapeId)
  const doorOpen = useTapeStore((state) => state.deckDoorOpen)
  const transport = useTapeStore((state) => state.transport)
  const active = !complete || explicitlyActive
  const [coachMode, setCoachMode] = useState(false)
  const [adding, setAdding] = useState(false)
  const wasActive = useRef(active)

  useEffect(() => {
    if (active && !wasActive.current) setCoachMode(false)
    wasActive.current = active
  }, [active])

  if (!active) return null

  if (!coachMode) {
    return (
      <div className="onboarding-scrim">
        <section className="onboarding-dialog" role="dialog" aria-modal="true" aria-labelledby="onboarding-title">
          <button className="onboarding-dismiss" aria-label={t('onboarding.skipGuide')} onClick={finish}><X size={16} /></button>
          <span className="onboarding-object"><CassetteTape size={48} strokeWidth={1} /></span>
          <p className="eyebrow">{t('onboarding.session')}</p>
          <h1 id="onboarding-title">{t('onboarding.title')}</h1>
          <p>{t('onboarding.intro')}</p>
          <div className="onboarding-ritual" aria-label={t('onboarding.steps')}><span>01 <b>{t('onboarding.shelf')}</b></span><i /><span>02 <b>{t('onboarding.case')}</b></span><i /><span>03 <b>{t('onboarding.deck')}</b></span><i /><span>04 <b>{t('onboarding.play')}</b></span></div>
          {albumCount === 0 ? (
            <button className="primary-action" disabled={adding} onClick={() => { setAdding(true); void onAddFolders().finally(() => setAdding(false)) }}><FolderPlus size={17} /> {t(adding ? 'onboarding.reading' : 'onboarding.addFolder')}</button>
          ) : (
            <button className="primary-action" onClick={() => setCoachMode(true)}><CassetteTape size={17} /> {t('onboarding.begin')}</button>
          )}
          <button className="onboarding-skip" onClick={finish}><SkipForward size={14} /> {t('onboarding.explore')}</button>
        </section>
      </div>
    )
  }

  let step = 1
  let titleKey: MessageKey = 'onboarding.step1.title'
  let detailKey: MessageKey = 'onboarding.step1.detail'
  if (view === 'case' && inspectedAlbumId && openCaseAlbumId !== inspectedAlbumId && heldAlbumId !== inspectedAlbumId) { step = 2; titleKey = 'onboarding.step2.title'; detailKey = 'onboarding.step2.detail' }
  if (view === 'case' && inspectedAlbumId === openCaseAlbumId && heldAlbumId !== inspectedAlbumId) { step = 3; titleKey = 'onboarding.step3.title'; detailKey = 'onboarding.step3.detail' }
  if (view === 'case' && heldAlbumId === inspectedAlbumId) { step = 4; titleKey = 'onboarding.step4.title'; detailKey = 'onboarding.step4.detail' }
  if (view === 'player' && heldAlbumId && !deckAlbumId && !deckMixtapeId && !doorOpen) { step = 5; titleKey = 'onboarding.step5.title'; detailKey = 'onboarding.step5.detail' }
  if (view === 'player' && heldAlbumId && doorOpen) { step = 6; titleKey = 'onboarding.step6.title'; detailKey = 'onboarding.step6.detail' }
  if (view === 'player' && (deckAlbumId || deckMixtapeId) && doorOpen) { step = 7; titleKey = 'onboarding.step7.title'; detailKey = 'onboarding.step7.detail' }
  if (view === 'player' && (deckAlbumId || deckMixtapeId) && !doorOpen) { step = 8; titleKey = 'onboarding.step8.title'; detailKey = 'onboarding.step8.detail' }
  const listening = transport === 'playing'

  return (
    <aside className={`onboarding-coach${listening ? ' is-complete' : ''}`} aria-live="polite" aria-label={t('onboarding.walkthrough')}>
      <span className="coach-index">{listening ? <Check size={16} /> : String(step).padStart(2, '0')}</span>
      <span><strong>{t(listening ? 'onboarding.playing' : titleKey)}</strong><small>{t(listening ? 'onboarding.complete' : detailKey)}</small></span>
      <div className="coach-progress" role="progressbar" aria-label={t('onboarding.progress')} aria-valuemin={0} aria-valuemax={8} aria-valuenow={Math.min(step, 8)} aria-valuetext={t('onboarding.progressText', { step: Math.min(step, 8) })}><i style={{ width: `${Math.min(step, 8) / 8 * 100}%` }} /></div>
      {listening ? <button onClick={finish}>{t('onboarding.finish')}</button> : <button onClick={finish}>{t('onboarding.skip')}</button>}
    </aside>
  )
}
