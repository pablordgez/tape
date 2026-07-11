import { useEffect, useRef, type CSSProperties } from 'react'
import type { Album } from '../data/albums'
import type { TapeSideLabel } from '../domain/cassette'
import { renderArtwork } from '../artwork/renderArtwork'

interface CassetteFaceProps {
  album: Album
  side?: TapeSideLabel
  profile: string
  volume?: number
  spinning?: boolean
  compact?: boolean
  title?: string
  artist?: string
}

export function CassetteFace({ album, side = 'A', profile, volume = 1, spinning = false, compact = false, title, artist }: CassetteFaceProps): React.JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null)
  const palette = album.appearance ? [album.appearance.primaryColor, album.appearance.secondaryColor, album.appearance.paperColor] : album.palette
  useEffect(() => {
    const target = canvas.current
    const craft = album.appearance?.craft
    if (!target || !craft) return
    void renderArtwork(target, craft, side === 'A' ? 'label-a' : 'label-b')
  }, [album.appearance?.craft, side])
  return <div className={`cassette-face${compact ? ' is-compact' : ''}`} style={{ '--cassette-accent': palette[0], '--cassette-trim': palette[1], '--cassette-paper': palette[2] } as CSSProperties} aria-hidden="true">
    <span className="cassette-face-ridge" />
    <div className="cassette-face-label">
      {album.appearance?.craft ? <canvas ref={canvas} width="1000" height="460" /> : null}
      <span className="cassette-face-copy"><small>{artist ?? album.artist}</small><strong>{title ?? album.title}{volume > 1 ? ` · VOL. ${volume}` : ''}</strong><em>{profile} · SIDE {side}</em></span>
    </div>
    <div className="cassette-face-reels"><i className={spinning ? 'is-spinning' : ''} /><span /><i className={spinning ? 'is-spinning reverse' : ''} /></div>
    <div className="cassette-face-window"><span /></div>
    {([['8%', '10%'], ['92%', '10%'], ['8%', '88%'], ['92%', '88%']] as const).map(([left, top]) => <b key={`${left}:${top}`} style={{ left, top }} />)}
  </div>
}
