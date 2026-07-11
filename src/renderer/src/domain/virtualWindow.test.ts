import { describe, expect, it } from 'vitest'
import { virtualWindow } from './virtualWindow'

describe('large cassette shelf virtualization', () => {
  it('renders the visible region plus bounded overscan', () => {
    expect(virtualWindow(50_000, 12_100, 1_210, 121, 5)).toEqual({ start: 95, end: 115 })
  })

  it('clamps both ends and handles empty collections', () => {
    expect(virtualWindow(12, 0, 600, 120, 5)).toEqual({ start: 0, end: 10 })
    expect(virtualWindow(12, 10_000, 600, 120, 5)).toEqual({ start: 6, end: 12 })
    expect(virtualWindow(0, 0, 600, 120)).toEqual({ start: 0, end: 0 })
  })
})
