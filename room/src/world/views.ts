import type { View } from './camera'

export type Place = 'room' | 'shelf' | 'deck' | 'tv' | 'bench' | 'walkman'

export const VIEWS: Record<Place, View> = {
  room: { pos: [2.0, 5.6, 23.5], to: [2.1, 4.0, -1], fov: 36, sway: 0.7, blur: 0, fit: 27 },
  shelf: { pos: [-2.6, 6.2, 8.4], to: [-2.6, 6.05, -2.2], fov: 34, sway: 0.35, blur: 0, fit: 9.4 },
  deck: { pos: [-2.6, 2.95, 9.7], to: [-2.6, 1.58, 0.3], fov: 31, sway: 0.3, blur: 0.25, fit: 5.2 },
  tv: { pos: [4.5, 2.2, 7.6], to: [4.55, 1.88, 0.3], fov: 33, sway: 0.3, blur: 0.2, fit: 4.6 },
  bench: { pos: [10.9, 7.2, 5.6], to: [10.9, 0.1, 0.25], fov: 36, sway: 0.25, blur: 0.15, fit: 6, exposure: 0.62 },
  walkman: { pos: [2.6, 3.2, 6.4], to: [2.7, 0.6, 1.4], fov: 32, sway: 0.25, blur: 0.35, focus: 3.6, fit: 3 }
}
