import { useEffect } from 'react'
import type { Mixtape, MixtapeHistory, PersistedMixtapeRecord } from '../../../shared/mixtape'
import { useMixtapeStore } from '../store/useMixtapeStore'

const LEGACY_KEY = 'tape-mixtapes-v1'
let initialization: Promise<PersistedMixtapeRecord[]> | null = null

function legacyRecords(): PersistedMixtapeRecord[] {
  try {
    const raw = localStorage.getItem(LEGACY_KEY)
    if (!raw) return []
    const persisted = JSON.parse(raw) as { state?: { tapes?: Mixtape[]; trackHistory?: Record<string, MixtapeHistory> } }
    const tapes = Array.isArray(persisted.state?.tapes) ? persisted.state.tapes : []
    const history = persisted.state?.trackHistory ?? {}
    return tapes.filter((tape) => tape && typeof tape.id === 'string').map((tape) => ({ tape, history: history[tape.id] ?? { past: [], future: [] } }))
  } catch {
    return []
  }
}

async function initializePersistence(): Promise<PersistedMixtapeRecord[]> {
  const api = window.tapeDesktop
  if (!api) return []
  const stored = await api.listMixtapes()
  if (stored.length) return stored
  const legacy = legacyRecords()
  for (const record of legacy) await api.saveMixtape(record)
  if (legacy.length) localStorage.removeItem(LEGACY_KEY)
  return legacy
}

export function useMixtapePersistence(): void {
  useEffect(() => {
    const api = window.tapeDesktop
    if (!api) {
      useMixtapeStore.getState().hydrateMixtapes([], {})
      return undefined
    }
    initialization ??= initializePersistence()
    let disposed = false
    let unsubscribe: (() => void) | undefined
    let saveTimer: number | undefined
    let persistedIds = new Set<string>()

    const flush = async (): Promise<void> => {
      const state = useMixtapeStore.getState()
      const currentIds = new Set(state.tapes.map((tape) => tape.id))
      const deletions = [...persistedIds].filter((id) => !currentIds.has(id)).map((id) => api.deleteMixtape(id))
      const saves = state.tapes.map((tape) => api.saveMixtape({ tape, history: state.trackHistory[tape.id] ?? { past: [], future: [] } }))
      await Promise.all([...deletions, ...saves])
      persistedIds = currentIds
    }

    void initialization.then((records) => {
      if (disposed) return
      const histories = Object.fromEntries(records.map((record) => [record.tape.id, record.history]))
      persistedIds = new Set(records.map((record) => record.tape.id))
      useMixtapeStore.getState().hydrateMixtapes(records.map((record) => record.tape), histories)
      unsubscribe = useMixtapeStore.subscribe(() => {
        if (saveTimer !== undefined) window.clearTimeout(saveTimer)
        saveTimer = window.setTimeout(() => { void flush().catch(() => undefined) }, 80)
      })
    }).catch(() => undefined)

    return () => {
      disposed = true
      unsubscribe?.()
      if (saveTimer !== undefined) window.clearTimeout(saveTimer)
    }
  }, [])
}
