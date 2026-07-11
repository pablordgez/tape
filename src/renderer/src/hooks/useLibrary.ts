import { useCallback, useEffect, useState } from 'react'
import type { AlbumAppearanceInput, GroupingResolution, LibrarySnapshot } from '../../../shared/library'

const EMPTY_LIBRARY: LibrarySnapshot = {
  roots: [],
  albums: [],
  issues: [],
  groupingIssues: [],
  scanning: false
}

export interface LibraryController {
  snapshot: LibrarySnapshot
  error: string | null
  addFolders: () => Promise<void>
  rescan: () => Promise<void>
  cancelScan: () => Promise<void>
  removeRoot: (rootId: string) => Promise<void>
  repairTrack: (trackId: string) => Promise<void>
  forgetMissingTrack: (trackId: string) => Promise<void>
  resolveGrouping: (groupId: string, resolution: GroupingResolution) => Promise<void>
  updateAlbumAppearance: (albumId: string, appearance: AlbumAppearanceInput) => Promise<void>
  chooseAlbumAppearanceImage: (albumId: string) => Promise<void>
}

export function useLibrary(): LibraryController {
  const [snapshot, setSnapshot] = useState<LibrarySnapshot>(EMPTY_LIBRARY)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const api = window.tapeDesktop
    if (!api) {
      setError('The desktop library bridge is unavailable. Run Tape through Electron, not a browser tab.')
      return undefined
    }

    let active = true
    const unsubscribe = api.onLibraryChanged((nextSnapshot) => {
      if (active) setSnapshot(nextSnapshot)
    })

    void api.getLibrary()
      .then((nextSnapshot) => {
        if (active) setSnapshot(nextSnapshot)
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : 'The music library could not be loaded.')
      })

    return () => {
      active = false
      unsubscribe()
    }
  }, [])

  const run = useCallback(async (operation: () => Promise<LibrarySnapshot>): Promise<void> => {
    setError(null)
    setSnapshot((current) => ({ ...current, scanning: true }))
    try {
      setSnapshot(await operation())
    } catch (reason) {
      setSnapshot((current) => ({ ...current, scanning: false }))
      setError(reason instanceof Error ? reason.message : 'The library operation failed.')
    }
  }, [])

  const addFolders = useCallback(async () => {
    const api = window.tapeDesktop
    if (!api) {
      setError('Folder selection is only available in the desktop application.')
      return
    }
    await run(api.chooseLibraryFolders)
  }, [run])

  const rescan = useCallback(async () => {
    const api = window.tapeDesktop
    if (!api) return
    await run(api.rescanLibrary)
  }, [run])

  const cancelScan = useCallback(async () => {
    const api = window.tapeDesktop
    if (!api) return
    setError(null)
    try {
      setSnapshot(await api.cancelLibraryScan())
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The scan could not be canceled safely.')
    }
  }, [])

  const removeRoot = useCallback(async (rootId: string) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.removeLibraryRoot(rootId))
  }, [run])

  const repairTrack = useCallback(async (trackId: string) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.repairLibraryTrack(trackId))
  }, [run])

  const forgetMissingTrack = useCallback(async (trackId: string) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.forgetMissingTrack(trackId))
  }, [run])

  const resolveGrouping = useCallback(async (groupId: string, resolution: GroupingResolution) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.resolveLibraryGrouping(groupId, resolution))
  }, [run])

  const updateAlbumAppearance = useCallback(async (albumId: string, appearance: AlbumAppearanceInput) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.updateAlbumAppearance(albumId, appearance))
  }, [run])

  const chooseAlbumAppearanceImage = useCallback(async (albumId: string) => {
    const api = window.tapeDesktop
    if (!api) return
    await run(() => api.chooseAlbumAppearanceImage(albumId))
  }, [run])

  return { snapshot, error, addFolders, rescan, cancelScan, removeRoot, repairTrack, forgetMissingTrack, resolveGrouping, updateAlbumAppearance, chooseAlbumAppearanceImage }
}
