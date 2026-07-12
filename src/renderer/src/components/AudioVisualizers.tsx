import { useEffect, useRef } from 'react'
import { useAudioEngine } from '../audio/AudioEngine'
import { useTapeStore } from '../store/useTapeStore'

export function Oscilloscope(): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { leftAnalyser, rightAnalyser } = useAudioEngine()
  const safeVisualizers = useTapeStore((state) => state.safeVisualizers)
  const scopeZoom = useTapeStore((state) => state.scopeZoom)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !leftAnalyser || !rightAnalyser) return undefined
    const context = canvas.getContext('2d')
    if (!context) return undefined
    const left = new Float32Array(leftAnalyser.fftSize)
    const right = new Float32Array(rightAnalyser.fftSize)
    let lastRevision = -1
    let lastWidth = 0
    let lastHeight = 0
    let frame = 0

    const draw = (): void => {
      const ratio = Math.min(window.devicePixelRatio, 2)
      const width = Math.max(1, Math.floor(canvas.clientWidth * ratio))
      const height = Math.max(1, Math.floor(canvas.clientHeight * ratio))
      const resized = canvas.width !== width || canvas.height !== height
      if (resized) {
        canvas.width = width
        canvas.height = height
      }
      const revision = leftAnalyser.revision
      if (!resized && revision === lastRevision && width === lastWidth && height === lastHeight) {
        frame = window.requestAnimationFrame(draw)
        return
      }
      lastWidth = width
      lastHeight = height
      if (revision !== lastRevision) {
        leftAnalyser.getFloatTimeDomainData(left)
        rightAnalyser.getFloatTimeDomainData(right)
        lastRevision = revision
      }
      context.clearRect(0, 0, width, height)
      const styles = getComputedStyle(canvas)
      const gridColor = styles.getPropertyValue('--scope-grid').trim() || 'rgba(185, 145, 104, .12)'
      const leftColor = styles.getPropertyValue('--scope-left').trim() || (safeVisualizers ? '#b99168' : '#dd8b4d')
      const rightColor = styles.getPropertyValue('--scope-right').trim() || (safeVisualizers ? '#a58a70' : '#ffd078')
      const centerColor = styles.getPropertyValue('--scope-center').trim() || leftColor
      context.strokeStyle = gridColor
      context.lineWidth = ratio
      context.beginPath()
      for (let division = 1; division < 10; division += 1) {
        const x = width * division / 10
        context.moveTo(x, 0)
        context.lineTo(x, height)
      }
      context.stroke()
      const drawChannel = (samples: Float32Array, center: number, color: string): void => {
        context.strokeStyle = color
        context.beginPath()
        const visibleSamples = Math.max(2, Math.floor(samples.length / scopeZoom))
        const sampleStart = Math.floor((samples.length - visibleSamples) / 2)
        const traceStart = 0
        for (let index = 0; index < visibleSamples; index += 1) {
          const x = traceStart + index / Math.max(1, visibleSamples - 1) * width
          const y = (center + (samples[sampleStart + index] ?? 0) * .2) * height
          if (index === 0) context.moveTo(x, y)
          else context.lineTo(x, y)
        }
        if (!safeVisualizers) {
          context.globalAlpha = .2
          context.lineWidth = ratio * 3
          context.stroke()
        }
        context.globalAlpha = 1
        context.lineWidth = ratio * 1.3
        context.stroke()
      }
      drawChannel(left, 0.27, leftColor)
      drawChannel(right, 0.73, rightColor)
      context.fillStyle = centerColor
      context.fillRect(width * .5 - ratio, 0, ratio * 2, height)
      frame = window.requestAnimationFrame(draw)
    }
    draw()
    return () => window.cancelAnimationFrame(frame)
  }, [leftAnalyser, rightAnalyser, safeVisualizers, scopeZoom])

  return <canvas className="scope-canvas" ref={canvasRef} aria-label="Live oscilloscope driven by the playing audio" />
}

interface VuMetersProps {
  playing: boolean
}

interface LevelMetersProps {
  playing: boolean
  label: string
}

export function LevelMeters({ playing, label }: LevelMetersProps): React.JSX.Element {
  const leftMeter = useRef<HTMLDivElement>(null)
  const rightMeter = useRef<HTMLDivElement>(null)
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
      smoothLeft = smoothLeft * .76 + Math.min(1, rms(leftData) * 4.6) * .24
      smoothRight = smoothRight * .76 + Math.min(1, rms(rightData) * 4.6) * .24
      leftMeter.current?.style.setProperty('--level', `${Math.round(smoothLeft * 100)}%`)
      rightMeter.current?.style.setProperty('--level', `${Math.round(smoothRight * 100)}%`)
      frame = window.requestAnimationFrame(draw)
    }
    draw()
    return () => window.cancelAnimationFrame(frame)
  }, [leftAnalyser, rightAnalyser])

  const segments = (): React.JSX.Element[] => Array.from({ length: 14 }, (_, index) => <i key={index} />)
  return (
    <div className="level-pair" aria-label={playing ? `Live stereo ${label}` : `${label} idle`}>
      <div className="level-channel"><span>L</span><div ref={leftMeter} className="level-ladder">{segments()}</div></div>
      <div className="level-channel"><span>R</span><div ref={rightMeter} className="level-ladder">{segments()}</div></div>
    </div>
  )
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
