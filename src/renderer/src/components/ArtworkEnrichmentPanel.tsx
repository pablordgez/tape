import { Check, ImagePlus, LoaderCircle, RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { ArtworkCandidate, LibraryAlbum } from '../../../shared/library'

interface ArtworkEnrichmentPanelProps {
  album: LibraryAlbum
  onOpenSettings: () => void
}

export function ArtworkEnrichmentPanel({ album, onOpenSettings }: ArtworkEnrichmentPanelProps): React.JSX.Element {
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [candidates, setCandidates] = useState<ArtworkCandidate[]>([])
  const [searching, setSearching] = useState(false)
  const [approvingId, setApprovingId] = useState<string | null>(null)
  const [restoring, setRestoring] = useState(false)
  const [error, setError] = useState('')
  const [fromCache, setFromCache] = useState(false)
  const [hasSearched, setHasSearched] = useState(false)

  useEffect(() => {
    let active = true
    setCandidates([])
    setError('')
    setHasSearched(false)
    void window.tapeDesktop?.getEnrichmentSettings()
      .then((settings) => { if (active) setEnabled(settings.enabled) })
      .catch((reason: unknown) => { if (active) setError(reason instanceof Error ? reason.message : 'Artwork settings are unavailable.') })
    return () => { active = false }
  }, [album.id])

  const search = async (): Promise<void> => {
    const api = window.tapeDesktop
    if (!api) return
    setSearching(true)
    setError('')
    try {
      const result = await api.searchArtwork(album.id)
      setCandidates(result.candidates)
      setFromCache(result.fromCache)
      setHasSearched(true)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Artwork search failed.')
    } finally {
      setSearching(false)
    }
  }

  const approve = async (candidate: ArtworkCandidate): Promise<void> => {
    const api = window.tapeDesktop
    if (!api) return
    setApprovingId(candidate.id)
    setError('')
    try {
      await api.approveArtwork(album.id, candidate.id)
      setCandidates([])
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Artwork could not be applied.')
    } finally {
      setApprovingId(null)
    }
  }

  const restoreLocalArtwork = async (): Promise<void> => {
    const api = window.tapeDesktop
    if (!api) return
    setRestoring(true)
    setError('')
    try {
      await api.restoreLocalArtwork(album.id)
      setCandidates([])
      setHasSearched(false)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Local artwork could not be restored.')
    } finally {
      setRestoring(false)
    }
  }

  const approvedArtwork = album.artworkProvenance ? (
    <div className="enrichment-approved">
      <p><Check size={13} /> Approved Cover Art Archive image · MBID {album.artworkProvenance.releaseGroupId}</p>
      <button onClick={() => void restoreLocalArtwork()} disabled={restoring}><RotateCcw size={13} /> {restoring ? 'Restoring…' : 'Restore local artwork'}</button>
    </div>
  ) : null

  return (
    <section className="enrichment-panel">
      <header><div><span>ARTWORK ARCHIVE</span><strong>Review before applying</strong></div><ShieldCheck size={17} /></header>
      {enabled === false ? (
        <>
          <div className="enrichment-disabled"><p>Online artwork is off. Tape will not contact any provider until you enable it.</p><button onClick={onOpenSettings}>Open privacy settings</button></div>
          {approvedArtwork}
        </>
      ) : (
        <>
          <div className="enrichment-search-row">
            <span><small>MUSICBRAINZ QUERY</small><strong>{album.artist} — {album.title}</strong></span>
            <button onClick={() => void search()} disabled={searching || enabled === null}>{searching ? <LoaderCircle className="spin" size={14} /> : <ImagePlus size={14} />}{searching ? 'Searching…' : 'Search artwork'}</button>
          </div>
          {fromCache && candidates.length ? <p className="enrichment-cache-note">Showing locally cached search results.</p> : null}
          {candidates.length ? (
            <div className="artwork-candidates" aria-label="Artwork candidates">
              {candidates.map((candidate) => (
                <article key={candidate.id}>
                  <img src={candidate.previewDataUrl} alt={`Candidate artwork for ${candidate.title}`} />
                  <div><strong>{candidate.title}</strong><span>{candidate.artist}</span><small>{candidate.firstReleaseDate || 'Date unknown'} · {candidate.primaryType || 'Release'} · {candidate.score}% match</small></div>
                  <span className={`confidence confidence-${candidate.confidence}`}>{candidate.confidence} confidence</span>
                  <button aria-label={`Approve artwork for ${candidate.title}`} disabled={Boolean(approvingId)} onClick={() => void approve(candidate)}>{approvingId === candidate.id ? <LoaderCircle className="spin" size={13} /> : <Check size={13} />} {approvingId === candidate.id ? 'Applying…' : 'Approve artwork'}</button>
                </article>
              ))}
            </div>
          ) : null}
          {!searching && enabled && !candidates.length && !album.artworkProvenance ? (
            <p className="enrichment-empty">{hasSearched
              ? 'No matching approved Cover Art Archive artwork was found for this release.'
              : 'Search approved Cover Art Archive results. Nothing is applied automatically.'}
            </p>
          ) : null}
          {approvedArtwork}
        </>
      )}
      {error ? <p className="enrichment-error" role="alert">{error}</p> : null}
    </section>
  )
}
