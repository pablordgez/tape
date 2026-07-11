import '@fontsource-variable/newsreader/index.css'
import '@fontsource/ibm-plex-mono/400.css'
import '@fontsource/ibm-plex-mono/500.css'
import '@fontsource/ibm-plex-mono/600.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { DetachedVisualizerSurface } from './components/DetachedVisualizerSurface'
import { AudioEngineProvider } from './audio/AudioEngine'
import './styles.css'

const root = document.getElementById('root')
if (!root) throw new Error('Missing application root.')

const detachedVisualizer = new URLSearchParams(window.location.search).get('surface') === 'visualizer'

createRoot(root).render(
  <StrictMode>
    <AudioEngineProvider>
      {detachedVisualizer ? <DetachedVisualizerSurface /> : <App />}
    </AudioEngineProvider>
  </StrictMode>
)
