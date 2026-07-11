import type { TapeDesktopApi } from '../../preload'

declare global {
  interface Window {
    tapeDesktop?: TapeDesktopApi
  }
}

export {}
