import type { ArtworkDocument, ArtworkImageLayer, ArtworkStickerLayer, ArtworkSurface } from '../../../shared/mixtape'

export const ARTWORK_WIDTH = 1000
export const ARTWORK_HEIGHT = 460

function loadImage(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new Error('Could not decode the selected image.'))
    image.src = source
  })
}

function roundedRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number): void {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.roundRect(x, y, width, height, r)
}

function drawPaper(context: CanvasRenderingContext2D, layer: Extract<ArtworkDocument['layers'][number], { kind: 'paper' }>): void {
  context.translate(layer.x + layer.width / 2, layer.y + layer.height / 2)
  context.rotate(layer.rotation * Math.PI / 180)
  context.shadowColor = 'rgba(30, 24, 14, .28)'
  context.shadowBlur = 10
  context.shadowOffsetX = 4
  context.shadowOffsetY = 6
  context.fillStyle = layer.pattern === 'kraft' ? '#b6925f' : layer.color
  roundedRect(context, -layer.width / 2, -layer.height / 2, layer.width, layer.height, 3)
  context.fill()
  context.shadowColor = 'transparent'
  context.save()
  roundedRect(context, -layer.width / 2, -layer.height / 2, layer.width, layer.height, 3)
  context.clip()
  context.strokeStyle = layer.pattern === 'kraft' ? 'rgba(72,45,22,.14)' : 'rgba(69,91,113,.22)'
  context.lineWidth = 1
  if (layer.pattern === 'lined') {
    for (let y = -layer.height / 2 + 28; y < layer.height / 2; y += 28) { context.beginPath(); context.moveTo(-layer.width / 2, y); context.lineTo(layer.width / 2, y); context.stroke() }
  } else if (layer.pattern === 'grid') {
    for (let y = -layer.height / 2 + 22; y < layer.height / 2; y += 22) { context.beginPath(); context.moveTo(-layer.width / 2, y); context.lineTo(layer.width / 2, y); context.stroke() }
    for (let x = -layer.width / 2 + 22; x < layer.width / 2; x += 22) { context.beginPath(); context.moveTo(x, -layer.height / 2); context.lineTo(x, layer.height / 2); context.stroke() }
  } else if (layer.pattern === 'kraft') {
    for (let i = 0; i < 80; i += 1) {
      const x = ((i * 73) % Math.max(1, layer.width)) - layer.width / 2
      const y = ((i * 47) % Math.max(1, layer.height)) - layer.height / 2
      context.fillStyle = i % 2 ? 'rgba(255,255,255,.07)' : 'rgba(55,30,11,.06)'
      context.fillRect(x, y, 18 + (i % 19), 1)
    }
  }
  context.restore()
}

async function drawImageLayer(context: CanvasRenderingContext2D, layer: ArtworkImageLayer | ArtworkStickerLayer): Promise<void> {
  const image = await loadImage(layer.dataUrl)
  context.translate(layer.x + layer.width / 2, layer.y + layer.height / 2)
  context.rotate(layer.rotation * Math.PI / 180)
  if (layer.kind === 'sticker') {
    const radius = layer.shape === 'round' ? Math.min(layer.width, layer.height) / 2 : layer.shape === 'die-cut' ? 20 : 2
    context.shadowColor = 'rgba(18,15,10,.34)'
    context.shadowBlur = 9
    context.shadowOffsetX = 3
    context.shadowOffsetY = 5
    context.fillStyle = layer.borderColor
    roundedRect(context, -layer.width / 2 - layer.borderWidth, -layer.height / 2 - layer.borderWidth, layer.width + layer.borderWidth * 2, layer.height + layer.borderWidth * 2, radius + layer.borderWidth)
    context.fill()
    context.shadowColor = 'transparent'
    context.save()
    roundedRect(context, -layer.width / 2, -layer.height / 2, layer.width, layer.height, radius)
    context.clip()
    context.drawImage(image, -layer.width / 2, -layer.height / 2, layer.width, layer.height)
    context.restore()
  } else {
    context.drawImage(image, -layer.width / 2, -layer.height / 2, layer.width, layer.height)
  }
}

export async function renderArtwork(canvas: HTMLCanvasElement, document: ArtworkDocument, surface: ArtworkSurface): Promise<void> {
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, canvas.width, canvas.height)
  if (!document.transparent) {
    context.fillStyle = document.background
    context.fillRect(0, 0, canvas.width, canvas.height)
  }

  const layerCanvas = window.document.createElement('canvas')
  layerCanvas.width = ARTWORK_WIDTH
  layerCanvas.height = ARTWORK_HEIGHT
  const layerContext = layerCanvas.getContext('2d')
  if (!layerContext) return

  for (const layer of document.layers) {
    if ((layer.surface ?? 'jcard') !== surface || !layer.visible) continue
    layerContext.save()
    layerContext.globalAlpha = layer.opacity
    if (layer.kind === 'stroke') {
      layerContext.globalCompositeOperation = layer.tool === 'eraser' ? 'destination-out' : layer.tool === 'marker' ? 'multiply' : 'source-over'
      layerContext.strokeStyle = layer.color
      layerContext.lineWidth = layer.size
      layerContext.lineCap = layer.tool === 'marker' ? 'square' : 'round'
      layerContext.lineJoin = 'round'
      layerContext.beginPath()
      for (let index = 0; index < layer.points.length; index += 2) {
        const x = layer.points[index] ?? 0
        const y = layer.points[index + 1] ?? 0
        if (index === 0) layerContext.moveTo(x, y)
        else layerContext.lineTo(x, y)
      }
      if (layer.points.length === 2) {
        layerContext.lineTo((layer.points[0] ?? 0) + 0.01, (layer.points[1] ?? 0) + 0.01)
      }
      layerContext.stroke()
    } else if (layer.kind === 'text') {
      layerContext.translate(layer.x, layer.y)
      layerContext.rotate(layer.rotation * Math.PI / 180)
      layerContext.fillStyle = layer.color
      layerContext.font = `600 ${layer.fontSize}px "IBM Plex Mono", monospace`
      layerContext.textBaseline = 'middle'
      layerContext.fillText(layer.text, 0, 0)
    } else if (layer.kind === 'paper') {
      drawPaper(layerContext, layer)
    } else {
      try { await drawImageLayer(layerContext, layer) } catch { /* Preserve unreadable editable layers. */ }
    }
    layerContext.restore()
  }

  context.drawImage(layerCanvas, 0, 0, canvas.width, canvas.height)
}
