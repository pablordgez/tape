import { beforeEach, describe, expect, it } from 'vitest'
import { useStickerStore } from './useStickerStore'

describe('sticker collection', () => {
  beforeEach(() => {
    localStorage.clear()
    useStickerStore.setState({ stickers: [] })
  })

  it('keeps imported stickers independently reusable and removable', () => {
    const id = useStickerStore.getState().addSticker('Road badge.png', 'data:image/png;base64,AA==')
    expect(id).toBeTruthy()
    expect(useStickerStore.getState().stickers).toMatchObject([{ id, name: 'Road badge.png' }])
    useStickerStore.getState().removeSticker(id!)
    expect(useStickerStore.getState().stickers).toEqual([])
  })

  it('rejects non-image data instead of retaining it in preferences', () => {
    expect(useStickerStore.getState().addSticker('bad', 'data:text/html;base64,AA==')).toBeNull()
    expect(useStickerStore.getState().stickers).toEqual([])
  })
})
