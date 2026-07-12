import { Activity, AudioWaveform, BarChart3, ExternalLink, Gauge, Orbit, Palette, Sparkles, X } from 'lucide-react'
import { useEffect, useRef, useState, type ComponentType } from 'react'
import { createPortal } from 'react-dom'
import { useAudioEngine } from '../audio/AudioEngine'
import { averageSignalBand } from '../audio/visualizerMath'
import { useTapeStore, type AppSkin, type VisualizerFps, type VisualizerMode, type VisualizerPalette } from '../store/useTapeStore'
import { APP_SKIN_BY_ID } from '../theme'

export type { VisualizerMode } from '../store/useTapeStore'

interface VisualizerWorkspaceProps {
  mode: VisualizerMode
  onModeChange: (mode: VisualizerMode) => void
  onClose: () => void
}

interface VisualizerDefinition {
  mode: VisualizerMode
  label: string
  description: string
  icon: ComponentType<{ size?: string | number }>
}

export const VISUALIZER_MODES: readonly VisualizerDefinition[] = [
  { mode: 'oscilloscope', label: 'Scope', description: 'Time-domain waveform', icon: AudioWaveform },
  { mode: 'spectrum', label: 'Spectrum', description: 'Log-frequency energy', icon: BarChart3 },
  { mode: 'waterfall', label: 'Waterfall', description: 'Frequency through time', icon: Activity },
  { mode: 'vectorscope', label: 'Vectorscope', description: 'Stereo image and phase', icon: Orbit },
  { mode: 'classic', label: 'Classic', description: 'Audio-reactive shader field', icon: Sparkles }
]

const VISUALIZER_PALETTES: Record<VisualizerPalette, { label: string; primary: string; secondary: string; primaryRgb: readonly [number, number, number]; secondaryRgb: readonly [number, number, number]; hue: number }> = {
  ember: { label: 'Ember', primary: '#ff9b50', secondary: '#ffd078', primaryRgb: [1, 0.33, 0.08], secondaryRgb: [1, 0.62, 0.18], hue: 24 },
  phosphor: { label: 'Phosphor', primary: '#9bf58a', secondary: '#d6ff9a', primaryRgb: [0.28, 0.92, 0.22], secondaryRgb: [0.68, 1, 0.32], hue: 108 },
  ice: { label: 'Ice', primary: '#86dfff', secondary: '#b7a5ff', primaryRgb: [0.18, 0.72, 1], secondaryRgb: [0.47, 0.35, 1], hue: 194 },
  ultraviolet: { label: 'Ultraviolet', primary: '#d78cff', secondary: '#ff6c9e', primaryRgb: [0.67, 0.2, 1], secondaryRgb: [1, 0.14, 0.42], hue: 282 },
  monochrome: { label: 'Monochrome', primary: '#f2f2f2', secondary: '#8c8c8c', primaryRgb: [0.89, 0.89, 0.89], secondaryRgb: [0.26, 0.26, 0.26], hue: 0 },
  paper: { label: 'Graphite', primary: '#262622', secondary: '#73736c', primaryRgb: [0.02, 0.02, 0.018], secondaryRgb: [0.17, 0.17, 0.15], hue: 54 },
  orbital: { label: 'Orbital', primary: '#d45b38', secondary: '#9bb7a9', primaryRgb: [0.66, 0.11, 0.04], secondaryRgb: [0.33, 0.47, 0.4], hue: 14 },
  field: { label: 'Field', primary: '#d9d49c', secondary: '#859150', primaryRgb: [0.7, 0.68, 0.34], secondaryRgb: [0.24, 0.34, 0.12], hue: 70 }
}

function paletteForSkin(appSkin: AppSkin, savedPalette: VisualizerPalette): VisualizerPalette {
  return APP_SKIN_BY_ID[appSkin].visualizerPalette ?? savedPalette
}

function useVisualizerSettings(): { safe: boolean; staticBackground: boolean; palette: (typeof VISUALIZER_PALETTES)[VisualizerPalette]; signal: (typeof APP_SKIN_BY_ID)[AppSkin]['signal']; intensity: number; scopeZoom: number; fps: VisualizerFps } {
  const safe = useTapeStore((state) => state.safeVisualizers)
  const savedPalette = useTapeStore((state) => state.visualizerPalette)
  const appSkin = useTapeStore((state) => state.appSkin)
  const intensity = useTapeStore((state) => state.visualizerIntensity)
  const scopeZoom = useTapeStore((state) => state.scopeZoom)
  const fps = useTapeStore((state) => state.visualizerFps)
  const staticBackground = useTapeStore((state) => state.visualizerStaticBackground)
  return { safe, staticBackground, palette: VISUALIZER_PALETTES[paletteForSkin(appSkin, savedPalette)], signal: APP_SKIN_BY_ID[appSkin].signal, intensity: safe ? Math.min(intensity, 0.58) : intensity, scopeZoom, fps: safe ? Math.min(fps, 30) as VisualizerFps : fps }
}

function fitCanvas(canvas: HTMLCanvasElement): { context: CanvasRenderingContext2D; width: number; height: number; ratio: number } | null {
  const context = canvas.getContext('2d')
  if (!context) return null
  const ratio = Math.min(window.devicePixelRatio, 2)
  const width = Math.max(1, Math.floor(canvas.clientWidth * ratio))
  const height = Math.max(1, Math.floor(canvas.clientHeight * ratio))
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  return { context, width, height, ratio }
}

function useAnimation(draw: (canvas: HTMLCanvasElement) => void, dependencies: readonly unknown[], fps: number): React.RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current
    if (!canvas) return undefined
    let frame = 0
    let lastDraw = -Infinity
    const interval = 1000 / fps
    const render = (now: number): void => {
      if (now - lastDraw >= interval - 1) {
        draw(canvas)
        lastDraw = now
      }
      frame = window.requestAnimationFrame(render)
    }
    frame = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(frame)
    // draw is intentionally reconstructed when the explicit analyser/settings dependencies change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...dependencies, fps])
  return ref
}

function FullOscilloscope(): React.JSX.Element {
  const { leftAnalyser, rightAnalyser } = useAudioEngine()
  const { safe, palette, signal, intensity, scopeZoom, fps } = useVisualizerSettings()
  const left = useRef<Float32Array<ArrayBuffer> | null>(null)
  const right = useRef<Float32Array<ArrayBuffer> | null>(null)
  const lastRevision = useRef(-1)
  const lastPaintKey = useRef('')
  const ref = useAnimation((canvas) => {
    const fit = fitCanvas(canvas)
    if (!fit || !leftAnalyser || !rightAnalyser) return
    left.current ??= new Float32Array(leftAnalyser.fftSize)
    right.current ??= new Float32Array(rightAnalyser.fftSize)
    const { context, width, height, ratio } = fit
    const revision = leftAnalyser.revision
    const paintKey = `${revision}:${width}:${height}:${safe}:${palette.primary}:${palette.secondary}:${intensity}:${scopeZoom}`
    if (paintKey === lastPaintKey.current) return
    lastPaintKey.current = paintKey
    if (revision !== lastRevision.current) {
      leftAnalyser.getFloatTimeDomainData(left.current)
      rightAnalyser.getFloatTimeDomainData(right.current)
      lastRevision.current = revision
    }
    context.fillStyle = signal.background
    context.fillRect(0, 0, width, height)
    context.strokeStyle = signal.grid
    context.lineWidth = ratio
    context.beginPath()
    for (let division = 1; division < 10; division += 1) {
      const x = width * division / 10
      context.moveTo(x, 0)
      context.lineTo(x, height)
    }
    context.stroke()
    for (const center of [0.27, 0.73]) {
      context.beginPath(); context.moveTo(0, height * center); context.lineTo(width, height * center); context.stroke()
    }
    const drawChannel = (samples: Float32Array, center: number, color: string, label: string): void => {
      context.strokeStyle = color
      context.beginPath()
      const visibleSamples = Math.max(2, Math.floor(samples.length / scopeZoom))
      const sampleStart = Math.floor((samples.length - visibleSamples) / 2)
      const traceStart = 0
      for (let index = 0; index < visibleSamples; index += 1) {
        const x = traceStart + index / Math.max(1, visibleSamples - 1) * width
        const y = height * (center + (samples[sampleStart + index] ?? 0) * .2 * intensity)
        if (index === 0) context.moveTo(x, y)
        else context.lineTo(x, y)
      }
      if (!safe) {
        context.globalAlpha = .2 * intensity
        context.lineWidth = Math.max(2, 3.2 * ratio)
        context.stroke()
      }
      context.globalAlpha = 1
      context.lineWidth = Math.max(1, 1.15 * ratio)
      context.stroke()
      context.fillStyle = color
      context.font = `${11 * ratio}px IBM Plex Mono`
      context.fillText(label, 9 * ratio, (center - 0.17) * height)
    }
    drawChannel(left.current, 0.27, palette.primary, 'L')
    drawChannel(right.current, 0.73, palette.secondary, 'R')
    context.fillStyle = palette.primary
    context.fillRect(width * .5 - ratio, 0, 2 * ratio, height)
  }, [leftAnalyser, rightAnalyser, safe, palette, signal, intensity, scopeZoom], fps)
  return <canvas ref={ref} className="visualizer-canvas" data-visualizer-canvas="oscilloscope" />
}

function Spectrum(): React.JSX.Element {
  const { analyser } = useAudioEngine()
  const { safe, palette, signal, intensity, fps } = useVisualizerSettings()
  const data = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const ref = useAnimation((canvas) => {
    const fit = fitCanvas(canvas)
    if (!fit || !analyser) return
    data.current ??= new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(data.current)
    const { context, width, height, ratio } = fit
    context.fillStyle = signal.background
    context.fillRect(0, 0, width, height)
    const bars = Math.max(36, Math.min(120, Math.floor(width / (10 * ratio))))
    const gap = 2.2 * ratio
    const barWidth = width / bars - gap
    for (let bar = 0; bar < bars; bar += 1) {
      const normalized = bar / Math.max(1, bars - 1)
      const bin = Math.min(data.current.length - 1, Math.round(normalized * (data.current.length - 1)))
      const value = (data.current[bin] ?? 0) / 255
      const barHeight = Math.max(1, value * height * 0.82 * intensity)
      const hue = palette.hue + normalized * (palette.hue === 0 ? 0 : 34)
      const saturation = palette.hue === 0 ? 0 : safe ? 34 : 78
      context.fillStyle = `hsl(${hue}, ${saturation}%, ${38 + value * 28}%)`
      context.fillRect(bar * (barWidth + gap), height - barHeight, barWidth, barHeight)
    }
  }, [analyser, safe, palette, signal, intensity], fps)
  return <canvas ref={ref} className="visualizer-canvas" data-visualizer-canvas="spectrum" />
}

function Waterfall(): React.JSX.Element {
  const { analyser } = useAudioEngine()
  const { safe, palette, signal, intensity, fps } = useVisualizerSettings()
  const data = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const ref = useAnimation((canvas) => {
    const fit = fitCanvas(canvas)
    if (!fit || !analyser) return
    data.current ??= new Uint8Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(data.current)
    const { context, width, height, ratio } = fit
    const rowHeight = Math.max(1, Math.floor(2 * ratio))
    context.drawImage(canvas, 0, 0, width, height - rowHeight, 0, rowHeight, width, height - rowHeight)
    const gradient = context.createLinearGradient(0, 0, width, 0)
    const stops = 80
    for (let stop = 0; stop <= stops; stop += 1) {
      const normalized = stop / stops
      const bin = Math.min(data.current.length - 1, Math.round(normalized * (data.current.length - 1)))
      const value = (data.current[bin] ?? 0) / 255
      const lightness = safe ? 12 + value * 38 : 5 + value * 64 * intensity
      const saturation = palette.hue === 0 ? 0 : safe ? 35 : 84
      gradient.addColorStop(normalized, `hsl(${palette.hue === 0 ? 0 : palette.hue - value * 48}, ${saturation}%, ${lightness}%)`)
    }
    context.fillStyle = gradient
    context.fillRect(0, 0, width, rowHeight)
  }, [analyser, safe, palette, signal, intensity], fps)
  return <canvas ref={ref} className="visualizer-canvas" data-visualizer-canvas="waterfall" />
}

function Vectorscope(): React.JSX.Element {
  const { leftAnalyser, rightAnalyser } = useAudioEngine()
  const { safe, palette, signal, intensity, fps } = useVisualizerSettings()
  const left = useRef<Float32Array<ArrayBuffer> | null>(null)
  const right = useRef<Float32Array<ArrayBuffer> | null>(null)
  const ref = useAnimation((canvas) => {
    const fit = fitCanvas(canvas)
    if (!fit || !leftAnalyser || !rightAnalyser) return
    left.current ??= new Float32Array(leftAnalyser.fftSize)
    right.current ??= new Float32Array(rightAnalyser.fftSize)
    leftAnalyser.getFloatTimeDomainData(left.current)
    rightAnalyser.getFloatTimeDomainData(right.current)
    const { context, width, height, ratio } = fit
    context.fillStyle = signal.background
    context.fillRect(0, 0, width, height)
    context.strokeStyle = signal.grid
    context.lineWidth = ratio
    context.beginPath()
    context.moveTo(width / 2, 0)
    context.lineTo(width / 2, height)
    context.moveTo(0, height / 2)
    context.lineTo(width, height / 2)
    context.stroke()
    context.strokeStyle = palette.secondary
    context.shadowColor = safe ? 'transparent' : palette.secondary
    context.shadowBlur = safe ? 0 : 11 * intensity * ratio
    context.lineWidth = 1.1 * ratio
    context.beginPath()
    const length = Math.min(left.current.length, right.current.length)
    for (let index = 0; index < length; index += 2) {
      const leftSample = left.current[index] ?? 0
      const rightSample = right.current[index] ?? 0
      const x = width / 2 + (leftSample - rightSample) * width * 0.31 * intensity
      const y = height / 2 - (leftSample + rightSample) * height * 0.31 * intensity
      if (index === 0) context.moveTo(x, y)
      else context.lineTo(x, y)
    }
    context.stroke()
  }, [leftAnalyser, rightAnalyser, safe, palette, signal, intensity], fps)
  return <canvas ref={ref} className="visualizer-canvas" data-visualizer-canvas="vectorscope" />
}

const VERTEX_SHADER = `#version 300 es
in vec2 a_position;
void main() { gl_Position = vec4(a_position, 0.0, 1.0); }
`

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 u_resolution;
uniform float u_time;
uniform float u_energy;
uniform float u_bass;
uniform float u_air;
uniform float u_beat;
uniform float u_safe;
uniform float u_intensity;
uniform vec3 u_primary;
uniform vec3 u_secondary;
uniform vec3 u_ink;
out vec4 outColor;

void main() {
  vec2 uv = (gl_FragCoord.xy * 2.0 - u_resolution.xy) / min(u_resolution.x, u_resolution.y);
  float radius = length(uv);
  float angle = atan(uv.y, uv.x);
  float folds = u_safe > 0.5 ? 4.0 : 7.0;
  float pulse = sin(radius * 14.0 - u_time * 1.15);
  float fan = cos(angle * folds + u_time * 0.17 + radius * 3.8);
  float ribbons = sin((uv.x + uv.y) * 6.2 + u_time * 0.24);
  float field = smoothstep(0.16, 0.91, 0.5 + 0.27 * pulse + 0.18 * fan + 0.12 * ribbons);
  float beatRing = exp(-abs(radius - (0.28 + u_beat * 0.28)) * 13.0) * u_beat;
  vec3 ink = u_ink;
  vec3 ember = u_safe > 0.5 ? vec3(0.55, 0.40, 0.24) : u_primary;
  vec3 teal = u_safe > 0.5 ? vec3(0.20, 0.29, 0.26) : u_secondary;
  vec3 color = mix(ink, mix(ember, teal, 0.42 + u_air * 0.22 + 0.18 * sin(angle * 2.0 + u_time * 0.18)), field);
  color *= smoothstep(1.55, 0.08, radius) * (0.34 + u_intensity * 0.42 + u_energy * 0.72 + u_bass * 0.18 + beatRing * 0.5);
  outColor = vec4(color, 1.0);
}
`

function compileShader(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader {
  const shader = gl.createShader(type)
  if (!shader) throw new Error('Could not create visualizer shader')
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? 'Visualizer shader compilation failed')
  return shader
}

function ClassicShader({ onUnavailable }: { onUnavailable: () => void }): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const { analyser } = useAudioEngine()
  const { safe, staticBackground, palette, signal, intensity, fps } = useVisualizerSettings()

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !analyser) return undefined
    const gl = canvas.getContext('webgl2', { antialias: false, powerPreference: 'high-performance' })
    if (!gl) { onUnavailable(); return undefined }
    const program = gl.createProgram()
    if (!program) { onUnavailable(); return undefined }
    let vertex: WebGLShader
    let fragment: WebGLShader
    try {
      vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
      fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER)
    } catch {
      onUnavailable()
      return undefined
    }
    gl.attachShader(program, vertex)
    gl.attachShader(program, fragment)
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { onUnavailable(); return undefined }
    const positionLocation = gl.getAttribLocation(program, 'a_position')
    const buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    const frequencyData = new Uint8Array(analyser.frequencyBinCount)
    const timeData = new Float32Array(analyser.fftSize)
    const uniforms = {
      resolution: gl.getUniformLocation(program, 'u_resolution'),
      time: gl.getUniformLocation(program, 'u_time'),
      energy: gl.getUniformLocation(program, 'u_energy'),
      bass: gl.getUniformLocation(program, 'u_bass'),
      air: gl.getUniformLocation(program, 'u_air'),
      beat: gl.getUniformLocation(program, 'u_beat'),
      safe: gl.getUniformLocation(program, 'u_safe'),
      intensity: gl.getUniformLocation(program, 'u_intensity'),
      primary: gl.getUniformLocation(program, 'u_primary'),
      secondary: gl.getUniformLocation(program, 'u_secondary'),
      ink: gl.getUniformLocation(program, 'u_ink')
    }
    let frame = 0
    const envelope = { energy: 0, bass: 0, air: 0, fastBass: 0, slowBass: 0, beat: 0 }
    const startedAt = performance.now()
    let lastDraw = -Infinity
    const interval = 1000 / fps
    const draw = (now: number): void => {
      frame = window.requestAnimationFrame(draw)
      if (now - lastDraw < interval - 1) return
      lastDraw = now
      const ratio = Math.min(window.devicePixelRatio, 2)
      const width = Math.max(1, Math.floor(canvas.clientWidth * ratio))
      const height = Math.max(1, Math.floor(canvas.clientHeight * ratio))
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width
        canvas.height = height
      }
      analyser.getByteFrequencyData(frequencyData)
      analyser.getFloatTimeDomainData(timeData)
      gl.viewport(0, 0, width, height)
      gl.useProgram(program)
      gl.enableVertexAttribArray(positionLocation)
      gl.vertexAttribPointer(positionLocation, 2, gl.FLOAT, false, 0, 0)
      gl.uniform2f(uniforms.resolution, width, height)
      gl.uniform1f(uniforms.time, staticBackground ? 0 : (performance.now() - startedAt) / 1000)
      let squareSum = 0
      for (const sample of timeData) squareSum += sample * sample
      const energyTarget = Math.min(1, Math.sqrt(squareSum / timeData.length) * 3.4)
      const bassTarget = Math.max(0, Math.min(1, (averageSignalBand(frequencyData, 0, .34) - .28) * 1.75))
      const airTarget = Math.max(0, Math.min(1, (averageSignalBand(frequencyData, .7, 1) - .24) * 1.55))
      envelope.energy += (energyTarget - envelope.energy) * (energyTarget > envelope.energy ? .16 : .045)
      envelope.bass += (bassTarget - envelope.bass) * .09
      envelope.air += (airTarget - envelope.air) * .055
      envelope.fastBass += (bassTarget - envelope.fastBass) * .24
      envelope.slowBass += (bassTarget - envelope.slowBass) * .018
      envelope.beat = Math.max(envelope.beat * .88, Math.max(0, envelope.fastBass - envelope.slowBass) * 2.4)
      gl.uniform1f(uniforms.energy, envelope.energy)
      gl.uniform1f(uniforms.bass, envelope.bass)
      gl.uniform1f(uniforms.air, envelope.air)
      gl.uniform1f(uniforms.beat, Math.min(1, envelope.beat))
      gl.uniform1f(uniforms.safe, safe ? 1 : 0)
      gl.uniform1f(uniforms.intensity, intensity)
      gl.uniform3f(uniforms.primary, ...palette.primaryRgb)
      gl.uniform3f(uniforms.secondary, ...palette.secondaryRgb)
      gl.uniform3f(uniforms.ink, ...signal.backgroundRgb)
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    }
    frame = window.requestAnimationFrame(draw)
    return () => {
      window.cancelAnimationFrame(frame)
      gl.deleteBuffer(buffer)
      gl.deleteShader(vertex)
      gl.deleteShader(fragment)
      gl.deleteProgram(program)
    }
  }, [analyser, safe, staticBackground, palette, signal, intensity, fps, onUnavailable])

  return <canvas ref={canvasRef} className="visualizer-canvas" data-visualizer-canvas="classic" data-visualizer-renderer="webgl2" />
}

function ClassicCanvas(): React.JSX.Element {
  const { analyser } = useAudioEngine()
  const { safe, palette, signal, intensity, fps } = useVisualizerSettings()
  const data = useRef<Uint8Array<ArrayBuffer> | null>(null)
  const timeData = useRef<Float32Array<ArrayBuffer> | null>(null)
  const smoothed = useRef<Float32Array<ArrayBuffer> | null>(null)
  const envelope = useRef({ energy: 0, fastBass: 0, slowBass: 0, beat: 0 })
  const ref = useAnimation((canvas) => {
    const fit = fitCanvas(canvas)
    if (!fit || !analyser) return
    data.current ??= new Uint8Array(analyser.frequencyBinCount)
    timeData.current ??= new Float32Array(analyser.fftSize)
    smoothed.current ??= new Float32Array(analyser.frequencyBinCount)
    analyser.getByteFrequencyData(data.current)
    analyser.getFloatTimeDomainData(timeData.current)
    const smoothData = smoothed.current
    for (let index = 0; index < data.current.length; index += 1) smoothData[index] = (smoothData[index] ?? 0) + ((data.current[index] ?? 0) - (smoothData[index] ?? 0)) * 0.055
    let squareSum = 0
    for (const sample of timeData.current) squareSum += sample * sample
    const energyTarget = Math.min(1, Math.sqrt(squareSum / timeData.current.length) * 3.4)
    const bassTarget = Math.max(0, Math.min(1, (averageSignalBand(data.current, 0, .34) - .28) * 1.75))
    envelope.current.energy += (energyTarget - envelope.current.energy) * (energyTarget > envelope.current.energy ? .16 : .045)
    envelope.current.fastBass += (bassTarget - envelope.current.fastBass) * .24
    envelope.current.slowBass += (bassTarget - envelope.current.slowBass) * .018
    envelope.current.beat = Math.max(envelope.current.beat * .88, Math.max(0, envelope.current.fastBass - envelope.current.slowBass) * 2.4)
    const { context, width, height, ratio } = fit
    context.fillStyle = signal.background
    context.fillRect(0, 0, width, height)
    const centerX = width / 2
    const centerY = height / 2
    const spokes = safe ? 48 : 84
    context.lineWidth = Math.max(1, 1.15 * ratio)
    context.globalCompositeOperation = safe ? 'source-over' : 'lighter'
    for (let index = 0; index < spokes; index += 1) {
      const normalized = index / spokes
      const bin = Math.floor(normalized * Math.min(data.current.length - 1, 260))
      const signal = (smoothData[bin] ?? 0) / 255
      const angle = normalized * Math.PI * 2 + performance.now() / (safe ? 90_000 : 18_000)
      const inner = Math.min(width, height) * (0.09 + envelope.current.beat * 0.025)
      const outer = inner + Math.min(width, height) * (envelope.current.energy * .24 + signal * .08 + envelope.current.beat * .08) * intensity
      context.strokeStyle = index % 2 ? palette.primary : palette.secondary
      context.globalAlpha = safe ? 0.34 : 0.16 + envelope.current.energy * .58 + signal * .16
      context.beginPath()
      context.moveTo(centerX + Math.cos(angle) * inner, centerY + Math.sin(angle) * inner)
      context.lineTo(centerX + Math.cos(angle) * outer, centerY + Math.sin(angle) * outer)
      context.stroke()
    }
    context.globalAlpha = 1
    context.globalCompositeOperation = 'source-over'
  }, [analyser, safe, palette, signal, intensity], fps)
  return <canvas ref={ref} className="visualizer-canvas" data-visualizer-canvas="classic" data-visualizer-renderer="canvas2d" />
}

function ClassicVisualizer(): React.JSX.Element {
  const [fallback, setFallback] = useState(false)
  const unavailable = useRef(() => setFallback(true)).current
  return fallback ? <ClassicCanvas /> : <ClassicShader onUnavailable={unavailable} />
}

function ActiveVisualizer({ mode }: { mode: VisualizerMode }): React.JSX.Element {
  if (mode === 'spectrum') return <Spectrum />
  if (mode === 'waterfall') return <Waterfall />
  if (mode === 'vectorscope') return <Vectorscope />
  if (mode === 'classic') return <ClassicVisualizer />
  return <FullOscilloscope />
}

export function VisualizerWorkspace({ mode, onModeChange, onClose }: VisualizerWorkspaceProps): React.JSX.Element {
  const detached = new URLSearchParams(window.location.search).get('surface') === 'visualizer'
  const { currentTrack, playing } = useAudioEngine()
  const active = VISUALIZER_MODES.find((candidate) => candidate.mode === mode) ?? VISUALIZER_MODES[0]
  const savedPalette = useTapeStore((state) => state.visualizerPalette)
  const appSkin = useTapeStore((state) => state.appSkin)
  const skinPalette = APP_SKIN_BY_ID[appSkin].visualizerPalette
  const palette = paletteForSkin(appSkin, savedPalette)
  const intensity = useTapeStore((state) => state.visualizerIntensity)
  const scopeZoom = useTapeStore((state) => state.scopeZoom)
  const fps = useTapeStore((state) => state.visualizerFps)
  const safe = useTapeStore((state) => state.safeVisualizers)
  const staticBackground = useTapeStore((state) => state.visualizerStaticBackground)
  const setPalette = useTapeStore((state) => state.setVisualizerPalette)
  const setIntensity = useTapeStore((state) => state.setVisualizerIntensity)
  const setScopeZoom = useTapeStore((state) => state.setScopeZoom)
  const setFps = useTapeStore((state) => state.setVisualizerFps)
  const setStaticBackground = useTapeStore((state) => state.setVisualizerStaticBackground)

  useEffect(() => {
    const handleKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return
      if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        event.preventDefault()
        const index = VISUALIZER_MODES.findIndex((candidate) => candidate.mode === mode)
        const delta = event.key === 'ArrowRight' ? 1 : -1
        onModeChange(VISUALIZER_MODES[(index + delta + VISUALIZER_MODES.length) % VISUALIZER_MODES.length]!.mode)
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [mode, onClose, onModeChange])

  useEffect(() => {
    const previousHtmlOverflow = document.documentElement.style.overflow
    const previousBodyOverflow = document.body.style.overflow
    document.documentElement.dataset.visualizerOpen = 'true'
    document.documentElement.style.overflow = 'hidden'
    document.body.style.overflow = 'hidden'
    return () => {
      delete document.documentElement.dataset.visualizerOpen
      document.documentElement.style.overflow = previousHtmlOverflow
      document.body.style.overflow = previousBodyOverflow
    }
  }, [])

  const workspace = (
    <section className="visualizer-workspace" role="dialog" aria-modal="true" aria-label="Audio visualizers">
      <header>
        <div>
          <p className="eyebrow">Signal room / live output</p>
          <h2>{active?.label}</h2>
          <span>{active?.description}</span>
        </div>
        <div className="visualizer-now"><i className={playing ? 'live' : ''} /><span>{currentTrack?.title ?? (playing ? 'Live audio' : 'No signal')}</span></div>
        {!detached ? <button className="visualizer-detach" onClick={() => void window.tapeDesktop?.openVisualizerWindow()} aria-label="Open visualizer in separate window"><ExternalLink size={17} /></button> : null}
        <button className="visualizer-close" onClick={onClose} aria-label="Close visualizers"><X size={20} /></button>
      </header>
      <div className="visualizer-stage">
        <ActiveVisualizer mode={mode} />
        {!playing ? <div className="visualizer-idle">PRESS PLAY FOR LIVE SIGNAL</div> : null}
      </div>
      <div className="visualizer-controls" aria-label="Visualizer presentation controls">
        <label>
          <Palette size={14} />
          <span>{skinPalette ? 'Skin color' : 'Color'}</span>
          <select aria-label="Visualizer color palette" value={palette} disabled={Boolean(skinPalette)} onChange={(event) => setPalette(event.target.value as VisualizerPalette)}>
            {(Object.entries(VISUALIZER_PALETTES) as [VisualizerPalette, (typeof VISUALIZER_PALETTES)[VisualizerPalette]][]).map(([value, definition]) => <option key={value} value={value}>{definition.label}</option>)}
          </select>
        </label>
        <label>
          <Gauge size={14} />
          <span>Intensity</span>
          <input aria-label="Visualizer intensity" type="range" min="10" max="100" value={Math.round(intensity * 100)} onChange={(event) => setIntensity(Number(event.target.value) / 100)} />
          <output>{Math.round(intensity * 100)}%</output>
        </label>
        <label className="visualizer-scope-zoom">
          <AudioWaveform size={14} />
          <span>Scope zoom</span>
          <input aria-label="Oscilloscope zoom" type="range" min="1" max="8" step="1" value={scopeZoom} disabled={mode !== 'oscilloscope'} onChange={(event) => setScopeZoom(Number(event.target.value))} />
          <output>{scopeZoom}×</output>
        </label>
        <fieldset>
          <legend>Frame rate</legend>
          {([24, 30, 60] as const).map((value) => <button key={value} type="button" aria-pressed={fps === value} onClick={() => setFps(value)}>{value}</button>)}
        </fieldset>
        <label className="visualizer-static"><input aria-label="Static visualizer background" type="checkbox" checked={staticBackground} onChange={(event) => setStaticBackground(event.target.checked)} /><span>Static background</span></label>
        <span className="visualizer-render-note">{safe ? `SAFE MODE · ${Math.min(fps, 30)} FPS EFFECTIVE` : `${fps} FPS TARGET`} · ← → CYCLE</span>
      </div>
      <nav aria-label="Visualizer modes">
        {VISUALIZER_MODES.map(({ mode: candidateMode, label, description, icon: Icon }) => (
          <button key={candidateMode} data-visualizer-mode={candidateMode} className={mode === candidateMode ? 'active' : ''} onClick={() => onModeChange(candidateMode)}>
            <Icon size={18} /><span><strong>{label}</strong><small>{description}</small></span>
          </button>
        ))}
      </nav>
    </section>
  )

  // The in-app workspace lives beside the application root. This keeps the modal
  // independent from themed stacking contexts, clipping, and transformed players.
  return detached ? workspace : createPortal(workspace, document.body)
}
