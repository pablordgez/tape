import { ArrowDown, ArrowUp, Eye, EyeOff, ImagePlus, MousePointer2, PenLine, Redo2, StickyNote, Trash2, Type, Undo2 } from 'lucide-react'
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  cloneArtwork,
  type ArtworkDocument,
  type ArtworkImageLayer,
  type ArtworkLayer,
  type ArtworkPaperLayer,
  type ArtworkStickerLayer,
  type ArtworkSurface,
  type ArtworkStrokeLayer,
  type ArtworkTextLayer
} from '../domain/mixtape'
import { ARTWORK_HEIGHT as HEIGHT, ARTWORK_WIDTH as WIDTH, renderArtwork } from '../artwork/renderArtwork'


interface ArtworkEditorProps {
  tapeId: string
  title: string
  document: ArtworkDocument
  onChange: (document: ArtworkDocument) => void
}

const layerId = (): string => globalThis.crypto?.randomUUID?.() ?? `layer-${Date.now()}-${Math.random().toString(16).slice(2)}`

function replaceLayer(document: ArtworkDocument, layerIdToReplace: string, update: (layer: ArtworkLayer) => ArtworkLayer): ArtworkDocument {
  return { ...document, layers: document.layers.map((layer) => layer.id === layerIdToReplace ? update(layer) : layer) }
}

export function ArtworkEditor({ tapeId, title, document, onChange }: ArtworkEditorProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const imageInputRef = useRef<HTMLInputElement | null>(null)
  const drawingRef = useRef<ArtworkStrokeLayer | null>(null)
  const gestureBaseRef = useRef<ArtworkDocument | null>(null)
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null)
  const [working, setWorking] = useState(() => cloneArtwork(document))
  const [past, setPast] = useState<ArtworkDocument[]>([])
  const [future, setFuture] = useState<ArtworkDocument[]>([])
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null)
  const [tool, setTool] = useState<'select' | 'brush' | 'marker' | 'eraser'>('marker')
  const [color, setColor] = useState('#a3462d')
  const [brushSize, setBrushSize] = useState(10)
  const [opacity, setOpacity] = useState(1)
  const [textDraft, setTextDraft] = useState(title)
  const [previewUrl, setPreviewUrl] = useState('')
  const [surface, setSurface] = useState<ArtworkSurface>('jcard')
  const [surfacePreviews, setSurfacePreviews] = useState<Record<ArtworkSurface, string>>({ jcard: '', 'case-front': '', 'label-a': '', 'label-b': '' })

  useEffect(() => {
    setWorking(cloneArtwork(document))
    setPast([])
    setFuture([])
    setSelectedLayerId(null)
    setTextDraft(title)
    setSurface('jcard')
  }, [tapeId])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let cancelled = false
    void renderArtwork(canvas, working, surface).then(async () => {
      if (cancelled) return
      setPreviewUrl(canvas.toDataURL('image/png'))
      const previews = {} as Record<ArtworkSurface, string>
      for (const candidate of ['jcard', 'case-front', 'label-a', 'label-b'] as const) {
        const previewCanvas = window.document.createElement('canvas')
        previewCanvas.width = WIDTH
        previewCanvas.height = HEIGHT
        await renderArtwork(previewCanvas, working, candidate)
        previews[candidate] = previewCanvas.toDataURL('image/png')
      }
      if (!cancelled) setSurfacePreviews(previews)
    })
    return () => { cancelled = true }
  }, [surface, working])

  const commit = (next: ArtworkDocument): void => {
    setPast((history) => [...history.slice(-39), cloneArtwork(working)])
    setFuture([])
    const upgraded = { ...next, version: 2 as const }
    setWorking(upgraded)
    onChange(upgraded)
  }

  const undo = (): void => {
    const previous = past.at(-1)
    if (!previous) return
    setPast((history) => history.slice(0, -1))
    setFuture((history) => [cloneArtwork(working), ...history].slice(0, 40))
    setWorking(cloneArtwork(previous))
    onChange(previous)
  }

  const redo = (): void => {
    const next = future[0]
    if (!next) return
    setFuture((history) => history.slice(1))
    setPast((history) => [...history.slice(-39), cloneArtwork(working)])
    setWorking(cloneArtwork(next))
    onChange(next)
  }

  const point = (event: ReactPointerEvent<HTMLCanvasElement>): [number, number] => {
    const bounds = event.currentTarget.getBoundingClientRect()
    return [
      (event.clientX - bounds.left) / bounds.width * WIDTH,
      (event.clientY - bounds.top) / bounds.height * HEIGHT
    ]
  }

  const beginGesture = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    event.currentTarget.setPointerCapture(event.pointerId)
    const [x, y] = point(event)
    if (tool === 'select') {
      const hit = [...surfaceLayers].reverse().find((layer) => {
        if (layer.kind === 'stroke') return false
        const width = layer.kind === 'text' ? Math.max(120, layer.text.length * layer.fontSize * .62) : layer.width
        const height = layer.kind === 'text' ? layer.fontSize * 1.5 : layer.height
        return x >= layer.x && x <= layer.x + width && y >= layer.y - (layer.kind === 'text' ? height / 2 : 0) && y <= layer.y + height
      })
      if (!hit || hit.kind === 'stroke') { setSelectedLayerId(null); return }
      gestureBaseRef.current = cloneArtwork(working)
      dragRef.current = { id: hit.id, offsetX: x - hit.x, offsetY: y - hit.y }
      setSelectedLayerId(hit.id)
      return
    }
    const layer: ArtworkStrokeLayer = {
      id: layerId(),
      kind: 'stroke',
      name: tool === 'eraser' ? 'Eraser stroke' : tool === 'marker' ? 'Marker stroke' : 'Brush stroke',
      tool,
      color,
      size: brushSize,
      opacity,
      visible: true,
      surface,
      points: [x, y]
    }
    gestureBaseRef.current = cloneArtwork(working)
    drawingRef.current = layer
    setWorking((current) => ({ ...current, layers: [...current.layers, layer] }))
    setSelectedLayerId(layer.id)
  }

  const continueGesture = (event: ReactPointerEvent<HTMLCanvasElement>): void => {
    const drag = dragRef.current
    if (drag && event.currentTarget.hasPointerCapture(event.pointerId)) {
      const [x, y] = point(event)
      setWorking((current) => replaceLayer(current, drag.id, (layer) => layer.kind === 'stroke' ? layer : ({ ...layer, x: x - drag.offsetX, y: y - drag.offsetY })))
      return
    }
    const drawing = drawingRef.current
    if (!drawing || !event.currentTarget.hasPointerCapture(event.pointerId)) return
    const [x, y] = point(event)
    drawing.points = [...drawing.points, x, y]
    setWorking((current) => replaceLayer(current, drawing.id, () => ({ ...drawing, points: [...drawing.points] })))
  }

  const finishGesture = (): void => {
    const base = gestureBaseRef.current
    if (dragRef.current && base) {
      dragRef.current = null
      gestureBaseRef.current = null
      setPast((history) => [...history.slice(-39), base])
      setFuture([])
      setWorking((current) => { const upgraded = { ...current, version: 2 as const }; onChange(upgraded); return upgraded })
      return
    }
    const drawing = drawingRef.current
    if (!drawing || !base) return
    const finalDocument = { ...cloneArtwork(base), version: 2 as const, layers: [...base.layers, { ...drawing, points: [...drawing.points] }] }
    drawingRef.current = null
    gestureBaseRef.current = null
    setWorking(finalDocument)
    setPast((history) => [...history.slice(-39), base])
    setFuture([])
    onChange(finalDocument)
  }

  const addText = (): void => {
    const value = textDraft.trim()
    if (!value) return
    const layer: ArtworkTextLayer = {
      id: layerId(), kind: 'text', name: `Text: ${value.slice(0, 18)}`, text: value,
      color, fontSize: 34, x: 90, y: 120, rotation: 0, opacity, visible: true, surface
    }
    commit({ ...working, layers: [...working.layers, layer] })
    setSelectedLayerId(layer.id)
  }

  const importImage = (file: File | undefined): void => {
    if (!file) return
    if (file.size > 8 * 1024 * 1024) return
    const reader = new FileReader()
    reader.onload = () => {
      if (typeof reader.result !== 'string') return
      const layer: ArtworkStickerLayer = {
        id: layerId(), kind: 'sticker', name: `Sticker: ${file.name}`, dataUrl: reader.result,
        shape: 'die-cut', borderColor: '#f5f0df', borderWidth: 10,
        x: 520, y: 80, width: 300, height: 220, rotation: -3, opacity: 1, visible: true, surface
      }
      commit({ ...working, layers: [...working.layers, layer] })
      setSelectedLayerId(layer.id)
    }
    reader.readAsDataURL(file)
  }

  const addPaper = (pattern: ArtworkPaperLayer['pattern']): void => {
    const layer: ArtworkPaperLayer = {
      id: layerId(), kind: 'paper', name: `${pattern[0]?.toUpperCase()}${pattern.slice(1)} paper`, pattern,
      color: pattern === 'kraft' ? '#b6925f' : '#f2e9cf', x: 240, y: 90, width: 420, height: 250,
      rotation: -2, opacity: 1, visible: true, surface
    }
    commit({ ...working, layers: [...working.layers, layer] })
    setSelectedLayerId(layer.id)
  }

  const surfaceLayers = working.layers.filter((layer) => (layer.surface ?? 'jcard') === surface)
  const selected = surfaceLayers.find((layer) => layer.id === selectedLayerId)
  const updateSelected = (update: (layer: ArtworkLayer) => ArtworkLayer): void => {
    if (!selectedLayerId) return
    commit(replaceLayer(working, selectedLayerId, update))
  }
  const moveSelected = (direction: -1 | 1): void => {
    if (!selectedLayerId) return
    const index = working.layers.findIndex((layer) => layer.id === selectedLayerId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= working.layers.length) return
    const layers = [...working.layers]
    const [layer] = layers.splice(index, 1)
    if (!layer) return
    layers.splice(target, 0, layer)
    commit({ ...working, layers })
  }

  return (
    <section className="artwork-workspace">
      <div className="artwork-surface-tabs" role="tablist" aria-label="Artwork surface">
        {([['jcard', 'J-card / insert'], ['case-front', 'Clear case'], ['label-a', 'Side A label'], ['label-b', 'Side B label']] as const).map(([value, label]) => <button key={value} role="tab" aria-selected={surface === value} className={surface === value ? 'active' : ''} onClick={() => { setSurface(value); setSelectedLayerId(null) }}>{label}</button>)}
      </div>
      <div className="artwork-toolbar" aria-label="Artwork tools">
        <button className={tool === 'select' ? 'active' : ''} onClick={() => setTool('select')}><MousePointer2 size={14} /> Move</button>
        <button className={tool === 'marker' ? 'active' : ''} onClick={() => setTool('marker')}><PenLine size={14} /> Marker</button>
        <button className={tool === 'brush' ? 'active' : ''} onClick={() => setTool('brush')}><PenLine size={14} /> Fine pen</button>
        <button className={tool === 'eraser' ? 'active' : ''} onClick={() => setTool('eraser')}><span className="eraser-glyph">◇</span> Eraser</button>
        <label>INK <input aria-label="Ink color" type="color" value={color} onChange={(event) => setColor(event.target.value)} /></label>
        <label>SIZE <input aria-label="Brush size" type="range" min="2" max="48" value={brushSize} onChange={(event) => setBrushSize(Number(event.target.value))} /></label>
        <label>OPACITY <input aria-label="Brush opacity" type="range" min="0.1" max="1" step="0.1" value={opacity} onChange={(event) => setOpacity(Number(event.target.value))} /></label>
        <button onClick={undo} disabled={!past.length} aria-label="Undo artwork"><Undo2 size={14} /></button>
        <button onClick={redo} disabled={!future.length} aria-label="Redo artwork"><Redo2 size={14} /></button>
        <span className="artwork-tool-divider" />
        <button onClick={() => addPaper('plain')}><StickyNote size={14} /> Paper</button>
        <button onClick={() => addPaper('lined')}>Lined</button>
        <button onClick={() => addPaper('grid')}>Grid</button>
        <button onClick={() => addPaper('kraft')}>Kraft</button>
      </div>

      <div className="artwork-stage-grid">
        <div>
          <div className="artwork-canvas-wrap">
            <canvas
              ref={canvasRef}
              className="artwork-canvas"
              width={WIDTH}
              height={HEIGHT}
              aria-label={surface === 'jcard' ? 'Wraparound J-card artwork canvas' : surface === 'case-front' ? 'Clear cassette case artwork canvas' : surface === 'label-a' ? 'Side A cassette label artwork canvas' : 'Side B cassette label artwork canvas'}
              onPointerDown={beginGesture}
              onPointerMove={continueGesture}
              onPointerUp={finishGesture}
              onPointerCancel={finishGesture}
            />
            {surface === 'jcard' ? <div className="artwork-guides" aria-hidden="true">
              <span className="guide-back">BACK / TRACK LIST</span>
              <span className="guide-spine">SPINE</span>
              <span className="guide-front">FRONT</span>
              <i className="fold-one" /><i className="fold-two" />
            </div> : surface === 'case-front' ? null : <div className="cassette-label-guides" aria-hidden="true"><span>{surface === 'label-a' ? 'SIDE A' : 'SIDE B'}</span><i /><i /><small>SAFE LABEL AREA</small></div>}
          </div>
          <p className="artwork-hint">{surface === 'jcard' ? 'Draw across the complete J-card. Dashed lines mark folds and safe areas; they are not printed.' : surface === 'case-front' ? 'Draw or place stickers directly on the clear outer case.' : 'Draw, type, or place images across the cassette label. Reel windows and safe-area guides are not printed.'}</p>
        </div>

        <aside className="artwork-layers">
          <header><span>LAYERS / {surface === 'jcard' ? 'J-CARD' : surface === 'case-front' ? 'CLEAR CASE' : surface === 'label-a' ? 'SIDE A' : 'SIDE B'}</span><span>{surfaceLayers.length}</span></header>
          <div className="artwork-add-row">
            <input aria-label="Artwork text" value={textDraft} onChange={(event) => setTextDraft(event.target.value)} />
            <button onClick={addText} aria-label="Add text layer"><Type size={14} /></button>
            <button onClick={() => imageInputRef.current?.click()} aria-label="Create image sticker"><ImagePlus size={14} /></button>
            <input ref={imageInputRef} hidden type="file" accept="image/*" onChange={(event) => importImage(event.target.files?.[0])} />
          </div>
          <div className="layer-list">
            {[...surfaceLayers].reverse().map((layer) => (
              <button key={layer.id} className={selectedLayerId === layer.id ? 'selected' : ''} onClick={() => setSelectedLayerId(layer.id)}>
                {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}<span>{layer.name}</span><small>{layer.kind}</small>
              </button>
            ))}
            {!surfaceLayers.length ? <p>Blank surface. Draw with a marker, add paper, type, or make an image sticker.</p> : null}
          </div>
          {selected ? (
            <div className="layer-inspector">
              <div className="layer-actions">
                <button onClick={() => updateSelected((layer) => ({ ...layer, visible: !layer.visible }))} aria-label="Toggle layer visibility">{selected.visible ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                <button onClick={() => moveSelected(1)} aria-label="Move layer up"><ArrowUp size={13} /></button>
                <button onClick={() => moveSelected(-1)} aria-label="Move layer down"><ArrowDown size={13} /></button>
                <button onClick={() => { commit({ ...working, layers: working.layers.filter((layer) => layer.id !== selected.id) }); setSelectedLayerId(null) }} aria-label="Delete layer"><Trash2 size={13} /></button>
              </div>
              <label>OPACITY <input type="range" min="0" max="1" step="0.05" value={selected.opacity} onChange={(event) => updateSelected((layer) => ({ ...layer, opacity: Number(event.target.value) }))} /></label>
              {selected.kind !== 'stroke' ? (
                <>
                  <label>X <input type="range" min="0" max={WIDTH} value={selected.x} onChange={(event) => updateSelected((layer) => layer.kind === 'stroke' ? layer : ({ ...layer, x: Number(event.target.value) }))} /></label>
                  <label>Y <input type="range" min="0" max={HEIGHT} value={selected.y} onChange={(event) => updateSelected((layer) => layer.kind === 'stroke' ? layer : ({ ...layer, y: Number(event.target.value) }))} /></label>
                  <label>ROTATE <input type="range" min="-180" max="180" value={selected.rotation} onChange={(event) => updateSelected((layer) => layer.kind === 'stroke' ? layer : ({ ...layer, rotation: Number(event.target.value) }))} /></label>
                </>
              ) : null}
              {selected.kind === 'text' ? <label>TYPE SIZE <input type="range" min="12" max="96" value={selected.fontSize} onChange={(event) => updateSelected((layer) => layer.kind === 'text' ? ({ ...layer, fontSize: Number(event.target.value) }) : layer)} /></label> : null}
              {selected.kind === 'image' || selected.kind === 'sticker' || selected.kind === 'paper' ? <label>SIZE <input type="range" min="80" max="800" value={selected.width} onChange={(event) => updateSelected((layer) => layer.kind === 'image' || layer.kind === 'sticker' || layer.kind === 'paper' ? ({ ...layer, width: Number(event.target.value), height: Number(event.target.value) * 0.66 }) : layer)} /></label> : null}
              {selected.kind === 'paper' ? <label>PAPER <select value={selected.pattern} onChange={(event) => updateSelected((layer) => layer.kind === 'paper' ? ({ ...layer, pattern: event.target.value as ArtworkPaperLayer['pattern'] }) : layer)}><option value="plain">Plain</option><option value="lined">Lined</option><option value="grid">Grid</option><option value="kraft">Kraft</option></select></label> : null}
              {selected.kind === 'sticker' ? <><label>SHAPE <select value={selected.shape} onChange={(event) => updateSelected((layer) => layer.kind === 'sticker' ? ({ ...layer, shape: event.target.value as ArtworkStickerLayer['shape'] }) : layer)}><option value="die-cut">Die-cut</option><option value="round">Round</option><option value="square">Square</option></select></label><label>BORDER <input type="range" min="0" max="30" value={selected.borderWidth} onChange={(event) => updateSelected((layer) => layer.kind === 'sticker' ? ({ ...layer, borderWidth: Number(event.target.value) }) : layer)} /></label></> : null}
            </div>
          ) : null}
        </aside>
      </div>

      <div className="artwork-preview">
        <div><span>LIVE FOLDED PREVIEW</span><small>Drag and edits remain layered in the saved tape.</small></div>
        <div className="jcase-preview" style={{ '--artwork-texture': `url(${surfacePreviews.jcard || previewUrl})` } as React.CSSProperties}>
          <div className="jcase-back" /><div className="jcase-spine">{title}</div><div className="jcase-front"><span>{title}</span></div>
        </div>
        <div className="cassette-label-previews">
          {(['label-a', 'label-b'] as const).map((labelSurface) => <div key={labelSurface} className="cassette-label-preview" style={{ '--label-texture': `url(${surfacePreviews[labelSurface]})` } as React.CSSProperties}><i /><i /><span>{labelSurface === 'label-a' ? 'A' : 'B'}</span></div>)}
        </div>
      </div>
    </section>
  )
}
