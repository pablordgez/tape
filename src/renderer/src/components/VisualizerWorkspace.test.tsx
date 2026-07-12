import { render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VisualizerWorkspace } from './VisualizerWorkspace'

vi.mock('../audio/AudioEngine', () => ({
  useAudioEngine: () => ({ currentTrack: null, playing: false, leftAnalyser: null, rightAnalyser: null, analyser: null })
}))

describe('visualizer workspace overflow', () => {
  afterEach(() => {
    document.documentElement.style.overflow = ''
    document.body.style.overflow = ''
    delete document.documentElement.dataset.visualizerOpen
    vi.restoreAllMocks()
  })

  it('locks page scrolling while open and restores the previous overflow values', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
    document.documentElement.style.overflow = 'auto'
    document.body.style.overflow = 'scroll'
    const { unmount } = render(<VisualizerWorkspace mode="oscilloscope" onModeChange={vi.fn()} onClose={vi.fn()} />)

    expect(document.documentElement).toHaveAttribute('data-visualizer-open', 'true')
    expect(document.documentElement.style.overflow).toBe('hidden')
    expect(document.body.style.overflow).toBe('hidden')

    unmount()
    expect(document.documentElement).not.toHaveAttribute('data-visualizer-open')
    expect(document.documentElement.style.overflow).toBe('auto')
    expect(document.body.style.overflow).toBe('scroll')
  })
})
