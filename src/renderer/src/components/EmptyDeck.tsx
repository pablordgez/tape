import { CassetteTape, LibraryBig } from 'lucide-react'
import { useI18n } from '../i18n'

interface EmptyDeckProps {
  kind: 'case' | 'player'
  onNavigate: () => void
}

export function EmptyDeck({ kind, onNavigate }: EmptyDeckProps): React.JSX.Element {
  const { t } = useI18n()
  return (
    <main className="empty-workspace">
      <div className="empty-workspace-icon"><CassetteTape size={54} strokeWidth={1} /></div>
      <p className="eyebrow">{t(kind === 'player' ? 'empty.deck' : 'empty.case')}</p>
      <h1>{t(kind === 'player' ? 'empty.chooseTape' : 'empty.openCabinet')}</h1>
      <p>{t(kind === 'player' ? 'empty.playerDetail' : 'empty.caseDetail')}</p>
      <button className="primary-action" onClick={onNavigate}><LibraryBig size={17} /> {t('empty.browse')}</button>
    </main>
  )
}
