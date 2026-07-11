export interface VirtualWindow {
  start: number
  end: number
}

export function virtualWindow(itemCount: number, scrollOffset: number, viewportSize: number, itemSize: number, overscan = 5): VirtualWindow {
  if (itemCount <= 0 || itemSize <= 0) return { start: 0, end: 0 }
  const visibleStart = Math.min(itemCount - 1, Math.floor(Math.max(0, scrollOffset) / itemSize))
  const visibleEnd = Math.ceil((Math.max(0, scrollOffset) + Math.max(0, viewportSize)) / itemSize)
  return {
    start: Math.max(0, visibleStart - overscan),
    end: Math.min(itemCount, Math.max(visibleStart + 1, visibleEnd + overscan))
  }
}
