import { create } from 'zustand'
import { persist } from 'zustand/middleware'

export interface StickerAsset {
  id: string
  name: string
  dataUrl: string
  createdAt: string
}

interface StickerState {
  stickers: StickerAsset[]
  addSticker: (name: string, dataUrl: string) => string | null
  removeSticker: (id: string) => void
}

const makeId = (): string => globalThis.crypto?.randomUUID?.() ?? `sticker-${Date.now()}-${Math.random().toString(16).slice(2)}`
const validImage = (value: string): boolean => value.length <= 8 * 1024 * 1024 && /^data:image\/(?:png|jpeg|webp);base64,/i.test(value)

export const useStickerStore = create<StickerState>()(persist((set) => ({
  stickers: [],
  addSticker: (name, dataUrl) => {
    if (!validImage(dataUrl)) return null
    const id = makeId()
    set((state) => ({
      stickers: [...state.stickers.slice(-79), { id, name: name.trim().slice(0, 120) || 'Untitled sticker', dataUrl, createdAt: new Date().toISOString() }]
    }))
    return id
  },
  removeSticker: (id) => set((state) => ({ stickers: state.stickers.filter((sticker) => sticker.id !== id) }))
}), {
  name: 'tape-sticker-library-v1',
  partialize: (state) => ({ stickers: state.stickers })
}))
