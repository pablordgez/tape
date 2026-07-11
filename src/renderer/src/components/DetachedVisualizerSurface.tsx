import { useState } from 'react'
import { useTapeStore, type VisualizerMode } from '../store/useTapeStore'
import { VisualizerWorkspace } from './VisualizerWorkspace'

export function DetachedVisualizerSurface(): React.JSX.Element {
  const preferred = useTapeStore((state) => state.visualizerMode)
  const setPreferred = useTapeStore((state) => state.setVisualizerMode)
  const [mode, setMode] = useState<VisualizerMode>(preferred)
  const changeMode = (next: VisualizerMode): void => { setMode(next); setPreferred(next) }
  return <main className="detached-visualizer-surface"><VisualizerWorkspace mode={mode} onModeChange={changeMode} onClose={() => window.close()} /></main>
}
