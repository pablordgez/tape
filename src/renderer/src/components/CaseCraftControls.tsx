import { ImagePlus, MousePointer2, PenLine, Save, StickyNote, Trash2, X } from 'lucide-react'
import { useRef, type DragEvent } from 'react'
import type { ArtworkDocument, ArtworkLayer, ArtworkPaperLayer, ArtworkStickerLayer } from '../domain/mixtape'
import { useStickerStore } from '../store/useStickerStore'

export type CaseCraftTool = 'select' | 'marker' | 'brush' | 'eraser'

interface CaseCraftControlsProps {
  document: ArtworkDocument
  tool: CaseCraftTool
  color: string
  size: number
  selectedLayerId: string | null
  onTool: (tool: CaseCraftTool) => void
  onColor: (color: string) => void
  onSize: (size: number) => void
  onDocument: (document: ArtworkDocument) => void
  onSave: () => void
  onCancel: () => void
}

export function CaseCraftControls({ document, tool, color, size, selectedLayerId, onTool, onColor, onSize, onDocument, onSave, onCancel }: CaseCraftControlsProps): React.JSX.Element {
  const inputRef = useRef<HTMLInputElement>(null)
  const stickers = useStickerStore((state) => state.stickers)
  const addSticker = useStickerStore((state) => state.addSticker)
  const removeSticker = useStickerStore((state) => state.removeSticker)
  const selected = document.layers.find((layer) => layer.id === selectedLayerId)
  const updateSelected = (update: (layer: ArtworkLayer) => ArtworkLayer): void => {
    if (!selectedLayerId) return
    onDocument({ ...document, layers: document.layers.map((layer) => layer.id === selectedLayerId ? update(layer) : layer) })
  }
  const dragPaper = (event: DragEvent, pattern: ArtworkPaperLayer['pattern']): void => {
    event.dataTransfer.setData('application/x-tape-paper', pattern)
    event.dataTransfer.effectAllowed = 'copy'
  }
  const importSticker = (file?: File): void => {
    if (!file || file.size > 8 * 1024 * 1024) return
    const reader = new FileReader()
    reader.onload = () => { if (typeof reader.result === 'string') addSticker(file.name, reader.result) }
    reader.readAsDataURL(file)
  }

  return <section className="case-craft-controls" aria-label="3D case craft controls">
    <header><span><strong>CRAFT SURFACE</strong><small>Draw on the open 3D case. Drag paper or stickers onto the exact spot.</small></span><button onClick={onCancel} aria-label="Close 3D craft mode"><X size={14} /></button></header>
    <div className="case-craft-tools" role="toolbar" aria-label="3D craft tools">
      <button className={tool === 'select' ? 'active' : ''} onClick={() => onTool('select')}><MousePointer2 size={13} /> MOVE</button>
      <button className={tool === 'marker' ? 'active' : ''} onClick={() => onTool('marker')}><PenLine size={13} /> MARKER</button>
      <button className={tool === 'brush' ? 'active' : ''} onClick={() => onTool('brush')}><PenLine size={12} /> PEN</button>
      <button className={tool === 'eraser' ? 'active' : ''} onClick={() => onTool('eraser')}>ERASER</button>
      <label>INK <input aria-label="3D craft ink color" type="color" value={color} onChange={(event) => onColor(event.target.value)} /></label>
      <label>SIZE <input aria-label="3D craft brush size" type="range" min="2" max="48" value={size} onChange={(event) => onSize(Number(event.target.value))} /></label>
    </div>
    <div className="case-craft-materials">
      <span>PAPER — DRAG TO CASE</span>
      <div>{(['plain', 'lined', 'grid', 'kraft'] as const).map((pattern) => <button key={pattern} draggable onDragStart={(event) => dragPaper(event, pattern)}><StickyNote size={12} /> {pattern}</button>)}</div>
    </div>
    <div className="case-sticker-collection">
      <header><span>STICKERS — DRAG TO CASE</span><button onClick={() => inputRef.current?.click()}><ImagePlus size={12} /> ADD</button><input ref={inputRef} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => importSticker(event.target.files?.[0])} /></header>
      <div>{stickers.map((sticker) => <article key={sticker.id}><button draggable onDragStart={(event) => { event.dataTransfer.setData('application/x-tape-sticker', sticker.id); event.dataTransfer.effectAllowed = 'copy' }} title={`Drag ${sticker.name} onto the 3D case`}><img src={sticker.dataUrl} alt="" /><span>{sticker.name}</span></button><button onClick={() => removeSticker(sticker.id)} aria-label={`Delete ${sticker.name} from sticker collection`}><Trash2 size={10} /></button></article>)}</div>
      {!stickers.length ? <p>Add an image to start a reusable sticker collection.</p> : null}
    </div>
    {selected && (selected.kind === 'paper' || selected.kind === 'sticker') ? <div className="case-craft-selection">
      <strong>SELECTED {selected.kind.toUpperCase()}</strong>
      <label>ROTATE <input type="range" min="-180" max="180" value={selected.rotation} onChange={(event) => updateSelected((layer) => layer.kind === 'paper' || layer.kind === 'sticker' ? ({ ...layer, rotation: Number(event.target.value) }) : layer)} /></label>
      <label>SIZE <input type="range" min="80" max="800" value={selected.width} onChange={(event) => updateSelected((layer) => layer.kind === 'paper' || layer.kind === 'sticker' ? ({ ...layer, width: Number(event.target.value), height: Number(event.target.value) * .66 }) : layer)} /></label>
      <label>OPACITY <input type="range" min=".1" max="1" step=".05" value={selected.opacity} onChange={(event) => updateSelected((layer) => ({ ...layer, opacity: Number(event.target.value) }))} /></label>
      {selected.kind === 'paper' ? <label>PATTERN <select value={selected.pattern} onChange={(event) => updateSelected((layer) => layer.kind === 'paper' ? ({ ...layer, pattern: event.target.value as ArtworkPaperLayer['pattern'] }) : layer)}><option value="plain">Plain</option><option value="lined">Lined</option><option value="grid">Grid</option><option value="kraft">Kraft</option></select></label> : null}
      {selected.kind === 'sticker' ? <label>SHAPE <select value={selected.shape} onChange={(event) => updateSelected((layer) => layer.kind === 'sticker' ? ({ ...layer, shape: event.target.value as ArtworkStickerLayer['shape'] }) : layer)}><option value="die-cut">Die-cut</option><option value="round">Round</option><option value="square">Square</option></select></label> : null}
      <button onClick={() => onDocument({ ...document, layers: document.layers.filter((layer) => layer.id !== selected.id) })}><Trash2 size={11} /> REMOVE FROM CASE</button>
    </div> : null}
    <footer><button onClick={onCancel}>CANCEL</button><button className="primary-action" onClick={onSave}><Save size={13} /> SAVE CRAFT</button></footer>
  </section>
}
