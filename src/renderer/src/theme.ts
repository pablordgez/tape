import type { AppSkin, VisualizerPalette } from './store/useTapeStore'

export interface AppSkinDefinition {
  id: AppSkin
  name: string
  detail: string
  visualizerPalette: VisualizerPalette | null
  signal: {
    background: string
    backgroundRgb: readonly [number, number, number]
    grid: string
    accent: string
  }
}

export const APP_SKIN_DEFINITIONS: readonly AppSkinDefinition[] = [
  { id: 'studio', name: 'Tape Studio', detail: 'Warm editorial workshop', visualizerPalette: null, signal: { background: '#080906', backgroundRgb: [0.025, 0.02, 0.014], grid: 'rgba(239, 216, 172, .14)', accent: '#d87b45' } },
  { id: 'black-minimal', name: 'Black Minimal', detail: 'Quiet monochrome gallery', visualizerPalette: 'monochrome', signal: { background: '#070707', backgroundRgb: [0.018, 0.018, 0.018], grid: 'rgba(255,255,255,.12)', accent: '#a8a8a5' } },
  { id: 'white-minimal', name: 'White Minimal', detail: 'Paper, graphite, and air', visualizerPalette: 'paper', signal: { background: '#ecece8', backgroundRgb: [0.84, 0.84, 0.82], grid: 'rgba(16,16,14,.14)', accent: '#8c8c86' } },
  { id: 'retrofuturist', name: 'Retrofuturist', detail: 'Space-age enamel and orbital instruments', visualizerPalette: 'orbital', signal: { background: '#183f45', backgroundRgb: [0.035, 0.18, 0.2], grid: 'rgba(234,224,196,.16)', accent: '#d45b38' } },
  { id: 'black-terminal', name: 'Terminal Black', detail: 'Monochrome console interface', visualizerPalette: 'monochrome', signal: { background: '#050505', backgroundRgb: [0.012, 0.012, 0.012], grid: 'rgba(255,255,255,.16)', accent: '#d8d8d8' } },
  { id: 'cyberdeck', name: 'Cyberdeck', detail: 'Rugged field-computing rig', visualizerPalette: 'field', signal: { background: '#0b1006', backgroundRgb: [0.02, 0.035, 0.012], grid: 'rgba(205,216,115,.16)', accent: '#cdd873' } }
]

export const APP_SKIN_BY_ID: Record<AppSkin, AppSkinDefinition> = Object.fromEntries(
  APP_SKIN_DEFINITIONS.map((skin) => [skin.id, skin])
) as Record<AppSkin, AppSkinDefinition>
