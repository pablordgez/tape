import { describe, expect, it } from 'vitest'
import { APP_SKIN_BY_ID, APP_SKIN_DEFINITIONS } from './theme'

describe('application skin registry', () => {
  it('defines each selectable workspace skin exactly once', () => {
    expect(APP_SKIN_DEFINITIONS.map((skin) => skin.id)).toEqual([
      'studio', 'black-minimal', 'white-minimal', 'retrofuturist', 'black-terminal', 'cyberdeck'
    ])
    expect(Object.keys(APP_SKIN_BY_ID)).toHaveLength(APP_SKIN_DEFINITIONS.length)
  })

  it('gives every skin a complete signal-room surface', () => {
    for (const skin of APP_SKIN_DEFINITIONS) {
      expect(skin.signal.background).toMatch(/^#(?:[0-9a-f]{3}){1,2}$/i)
      expect(skin.signal.backgroundRgb).toHaveLength(3)
      expect(skin.signal.backgroundRgb.every((channel) => channel >= 0 && channel <= 1)).toBe(true)
      expect(skin.signal.grid).toContain('rgba(')
      expect(skin.signal.accent).toMatch(/^#(?:[0-9a-f]{3}){1,2}$/i)
    }
    expect(APP_SKIN_BY_ID['black-terminal'].visualizerPalette).toBe('monochrome')
  })
})
