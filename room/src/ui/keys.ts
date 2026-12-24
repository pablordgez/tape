/** Teclado: todo lo que se hace con las manos se puede hacer con las teclas. */
import type { Settings } from '@shared/types'
import { api, type Library } from '../data/library'
import type { Player } from '../hifi/player'
import type { House } from '../house'
import { clamp } from '../core/motion'
import type { Place } from '../world/views'
import { t } from './i18n'

export const ACTIONS = ['play', 'stop', 'prev', 'next', 'flip', 'eject', 'volup', 'voldown', 'room', 'search', 'mini', 'full'] as const
export type Action = (typeof ACTIONS)[number]
const DEFAULT: Record<Action, string> = { play: ' ', stop: 'Backspace', prev: ',', next: '.', flip: 'f', eject: 'e', volup: '+', voldown: '-', room: '0', search: 'Ctrl+f', mini: 'm', full: 'F11' }
export const keyOf = (a: Action, m: Settings['keys']) => m[a] ?? DEFAULT[a]
export const prettyKey = (k: string) => ({ ' ': '␣', Backspace: '⌫', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: '↵', Escape: 'Esc' })[k] ?? (k.length === 1 ? k.toUpperCase() : k)

interface Ctx { house: House; lib: Library; player: Player; search(q: string, focus?: boolean): void; overlay(e: KeyboardEvent): boolean; decorate(): void; say(s: string): void; escape(): boolean; undo(redo: boolean): boolean }

export function keyboard(c: Ctx) {
  const { house, lib, player } = c
  const places: Place[] = ['room', 'shelf', 'deck', 'walkman', 'tv', 'bench']
  const speak = (id: string | null) => { const q = id && lib.get(id); if (q) c.say(`${q.title}, ${q.artist || t('filter.mixes')}, C-${q.length}`) }
  addEventListener('keydown', (e) => {
    if (c.overlay(e)) return
    const el = e.target as HTMLElement
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) && (el as HTMLInputElement).type !== 'range') return
    const mod = e.ctrlKey || e.metaKey, name = (mod ? 'Ctrl+' : '') + e.key, place = house.place.value, h = house.hand, onShelf = place === 'shelf' && !h
    if (mod && e.key.toLowerCase() === 'z') { if (c.undo(e.shiftKey)) e.preventDefault(); return }
    if (mod && e.key.toLowerCase() === 'y') { if (c.undo(true)) e.preventDefault(); return }
    const btn = el.tagName === 'BUTTON'
    if (btn && (e.key === 'Enter' || e.key === ' ')) return
    const act = ACTIONS.find((a) => { const k = keyOf(a, lib.settings.value.keys); return k === name || k.toLowerCase() === name.toLowerCase() })
    // en la estantería, las letras son para buscar
    const letter = !mod && !e.altKey && e.key.length === 1 && /[\p{L}]/u.test(e.key)
    if (letter && !h && (place === 'shelf' || place === 'room')) { e.preventDefault(); house.go('shelf'); c.search(lib.query.value + e.key, true); return }
    if (!mod && /^[1-6]$/.test(e.key)) { house.go(places[Number(e.key) - 1]); return }

    if (e.key === 'Escape') { e.preventDefault(); if (c.escape()) return; if (h && place !== 'bench') void house.putAway(h); else if (lib.query.value) c.search(''); else house.go('room'); return }
    if (e.key.startsWith('Arrow')) {
      const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0, dy = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0
      if (onShelf) { e.preventDefault(); const id = house.shelf.neighbor(house.shelf.hover, dx, dy); house.shelf.hover = id; if (id) house.shelf.reveal(id); house.foley.play('tick', 0.5); speak(id); return }
      if (place === 'room' && !h) { house.go('shelf'); return }
      if (h && h.boxAt === 'hand' && h.reelAt === 'case' && dx) { house.nudgeSpin(dx); return }
      if (dx && player.tape) { player.seek(player.bay!.pos + dx * (e.shiftKey ? 30 : 10)); return }
      if (dy) { lib.set({ volume: clamp(lib.settings.value.volume - dy * 0.04) }); return }
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (h) { if (h.reelAt === 'hand') void house.insert(h, place === 'walkman' ? 'W' : 'A'); else if (h.reelAt === 'case') void house.playNow(h.obj.tape.id) }
      else if (onShelf && house.shelf.hover) void house.take(house.shelf.hover)
      else if (place === 'room') house.go('shelf')
      return
    }
    if (h && h.reelAt === 'case' && !mod && e.key.toLowerCase() === 'o') { if (h.obj.open) void house.takeOut(h); else house.toggleCase(h); return }
    if (h && !mod && e.key.toLowerCase() === 'd') { c.decorate(); return }
    if (!act) return
    e.preventDefault()
    const s = lib.settings.value, bay = player.active
    if (act === 'play') { if (player.tape) { if (player.motion === 'stop') house.press(bay!, 'play'); else player.toggle() } }
    if (act === 'stop') player.stop()
    if (act === 'next') player.next()
    if (act === 'prev') player.prev()
    if (act === 'flip') void house.flip()
    if (act === 'eject') house.press(place === 'walkman' ? 'W' : (bay ?? 'A'), 'eject')
    if (act === 'volup' || act === 'voldown') lib.set({ volume: clamp(s.volume + (act === 'volup' ? 0.05 : -0.05)) })
    if (act === 'room') house.go('room')
    if (act === 'search') { house.go('shelf'); c.search(lib.query.value, true) }
    if (act === 'mini') void api().window('mini')
    if (act === 'full') void api().window('fullscreen')
  })
}
