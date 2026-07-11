import { useEffect, useRef } from 'react'
import { useAudioEngine } from '../audio/AudioEngine'
import { appendWaveformHistory, type WaveformEnvelopePoint } from '../audio/visualizerMath'
import { useTapeStore } from '../store/useTapeStore'

export function Oscilloscope(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { leftAnalyser, rightAnalyser } = useAudioEngine()
  const safeVisualizers = useTapeStore((state) => state.safeVisualizers)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !leftAnalyser || !rightAnalyser) return undefined
    const context = canvas.getContext('2d')
    if (!context) return undefined
    const left = new Float32Array(leftAnalyser.fftSize)
    const right = new Float32Array(rightAnalyser.fftSize)
    const leftHistory: WaveformEnvelopePoint[] = []
    const rightHistory: WaveformEnvelopePoint[] = []
    let lastRevision = -1
    let frame = 0

    const draw = (): void => {
      const ratio = Math.min(window.devicePixelRatio, 2)
      const width = Math.max(1, Math.floor(canvas.clientWidth * ratio))
      const height = Math.max(1, Math.floor(canvas.clientHeight * ratio))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      const historyLimit = Math.max(80, Math.floor(width / (2 * ratio)))
      if (leftAnalyser.revision !== lastRevision) {
        leftAnalyser.getFloatTimeDomainData(left)
        rightAnalyser.getFloatTimeDomainData(right)
        appendWaveformHistory(leftHistory, left, 3, historyLimit)
        appendWaveformHistory(rightHistory, right, 3, historyLimit)
        lastRevision = leftAnalyser.revision
      }
      context.clearRect(0, 0, width, height)
      context.strokeStyle = safeVisualizers ? '#b99168' : '#dd8b4d'
      context.lineWidth = ratio * 1.3
      context.shadowColor = safeVisualizers ? 'transparent' : 'rgba(221, 139, 77, 0.55)'
      context.shadowBlur = safeVisualizers ? 0 : 5 * ratio
      const drawChannel = (history: WaveformEnvelopePoint[], center: number, color: string): void => {
        context.strokeStyle = color
        context.beginPath()
        const startX = width - history.length / historyLimit * width
        for (let index = 0; index < history.length; index += 1) {
          const point = history[index]!
          const x = startX + index / Math.max(1, historyLimit - 1) * width
          context.moveTo(x, (center + point.minimum * .2) * height)
          context.lineTo(x, (center + point.maximum * .2) * height)
        }
        context.stroke()
      }
      drawChannel(leftHistory, 0.27, safeVisualizers ? '#b99168' : '#dd8b4d')
      drawChannel(rightHistory, 0.73, safeVisualizers ? '#a58a70' : '#ffd078')
      frame = window.requestAnimationFrame(draw)
    }
    draw()
    return () => window.cancelAnimationFrame(frame)
  }, [leftAnalyser, rightAnalyser, safeVisualizers])

  return <canvas className="scope-canvas" ref={canvasRef} aria-label="Live oscilloscope driven by the playing audio" />
}

interface VuMetersProps {
  playing: boolean
}

export function VuMeters({ playing }: VuMetersProps): React.JSX.Element {
  const leftNeedle = useRef<HTMLSpanElement>(null)
  const rightNeedle = useRef<HTMLSpanElement>(null)
  const { leftAnalyser, rightAnalyser } = useAudioEngine()

  useEffect(() => {
    if (!leftAnalyser || !rightAnalyser) return undefined
    const leftData = new Float32Array(leftAnalyser.fftSize)
    const rightData = new Float32Array(rightAnalyser.fftSize)
    let frame = 0
    let smoothLeft = 0
    let smoothRight = 0
    const rms = (values: Float32Array): number => Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / values.length)

    const draw = (): void => {
      leftAnalyser.getFloatTimeDomainData(leftData)
      rightAnalyser.getFloatTimeDomainData(rightData)
      smoothLeft = smoothLeft * 0.82 + Math.min(1, rms(leftData) * 4.2) * 0.18
      smoothRight = smoothRight * 0.82 + Math.min(1, rms(rightData) * 4.2) * 0.18
      const leftAngle = -42 + smoothLeft * 78
      const rightAngle = -42 + smoothRight * 78
      if (leftNeedle.current) leftNeedle.current.style.transform = `rotate(${leftAngle}deg)`
      if (rightNeedle.current) rightNeedle.current.style.transform = `rotate(${rightAngle}deg)`
      frame = window.requestAnimationFrame(draw)
    }
    draw()
    return () => window.cancelAnimationFrame(frame)
  }, [leftAnalyser, rightAnalyser])

  return (
    <div className="vu-pair" aria-label={playing ? 'Live stereo VU meters' : 'Stereo VU meters idle'}>
      <div className="vu-meter"><span ref={leftNeedle} className="needle" /><i>-20</i><i>-7</i><i>0</i><i>+3</i></div>
      <div className="vu-meter"><span ref={rightNeedle} className="needle" /><i>-20</i><i>-7</i><i>0</i><i>+3</i></div>
    </div>
  )
}
