import { contextBridge, ipcRenderer } from 'electron'
import type { AlbumAppearanceInput, ArtworkSearchResult, EnrichmentCacheInfo, EnrichmentSettings, GroupingResolution, LibrarySnapshot } from '../shared/library'
import type { NativeOutputDevice, NativeTransportStatus, NativeTransportTrackInput } from '../shared/transport'
import type { PersistedMixtapeRecord } from '../shared/mixtape'
import type { UpdateStatus } from '../shared/update'

export interface TapeDesktopApi {
  platform: NodeJS.Platform
  getLibrary: () => Promise<LibrarySnapshot>
  chooseLibraryFolders: () => Promise<LibrarySnapshot>
  rescanLibrary: () => Promise<LibrarySnapshot>
  cancelLibraryScan: () => Promise<LibrarySnapshot>
  removeLibraryRoot: (rootId: string) => Promise<LibrarySnapshot>
  repairLibraryTrack: (trackId: string) => Promise<LibrarySnapshot>
  forgetMissingTrack: (trackId: string) => Promise<LibrarySnapshot>
  resolveLibraryGrouping: (groupId: string, resolution: GroupingResolution) => Promise<LibrarySnapshot>
  getEnrichmentSettings: () => Promise<EnrichmentSettings>
  setEnrichmentEnabled: (enabled: boolean) => Promise<EnrichmentSettings>
  getEnrichmentCacheInfo: () => Promise<EnrichmentCacheInfo>
  clearEnrichmentCache: () => Promise<EnrichmentCacheInfo>
  searchArtwork: (albumId: string) => Promise<ArtworkSearchResult>
  approveArtwork: (albumId: string, candidateId: string) => Promise<LibrarySnapshot>
  restoreLocalArtwork: (albumId: string) => Promise<LibrarySnapshot>
  updateAlbumAppearance: (albumId: string, appearance: AlbumAppearanceInput) => Promise<LibrarySnapshot>
  chooseAlbumAppearanceImage: (albumId: string) => Promise<LibrarySnapshot>
  exportDiagnostics: () => Promise<{ canceled: boolean; filePath?: string }>
  listMixtapes: () => Promise<PersistedMixtapeRecord[]>
  saveMixtape: (record: PersistedMixtapeRecord) => Promise<void>
  deleteMixtape: (tapeId: string) => Promise<void>
  openVisualizerWindow: () => Promise<void>
  configureTransport: (tracks: NativeTransportTrackInput[], startIndex: number) => Promise<NativeTransportStatus>
  playTransport: () => Promise<NativeTransportStatus>
  pauseTransport: () => Promise<NativeTransportStatus>
  stopTransport: () => Promise<NativeTransportStatus>
  seekTransport: (positionMs: number) => Promise<NativeTransportStatus>
  selectTransportTrack: (index: number) => Promise<NativeTransportStatus>
  setTransportGain: (volume: number, balance: number) => Promise<NativeTransportStatus>
  getTransportStatus: () => Promise<NativeTransportStatus>
  listOutputDevices: () => Promise<{ devices: NativeOutputDevice[]; selectedDeviceId: string }>
  selectOutputDevice: (deviceId: string) => Promise<NativeTransportStatus>
  restartNativeTransportForTest: () => Promise<void>
  getUpdateStatus: () => Promise<UpdateStatus>
  checkForUpdates: () => Promise<UpdateStatus>
  downloadUpdate: () => Promise<UpdateStatus>
  installUpdate: () => Promise<void>
  onUpdateStatus: (callback: (status: UpdateStatus) => void) => () => void
  onLibraryChanged: (callback: (snapshot: LibrarySnapshot) => void) => () => void
}

const api: TapeDesktopApi = {
  platform: process.platform,
  getLibrary: () => ipcRenderer.invoke('library:get') as Promise<LibrarySnapshot>,
  chooseLibraryFolders: () => ipcRenderer.invoke('library:choose-folders') as Promise<LibrarySnapshot>,
  rescanLibrary: () => ipcRenderer.invoke('library:rescan') as Promise<LibrarySnapshot>,
  cancelLibraryScan: () => ipcRenderer.invoke('library:cancel-scan') as Promise<LibrarySnapshot>,
  removeLibraryRoot: (rootId) => ipcRenderer.invoke('library:remove-root', rootId) as Promise<LibrarySnapshot>,
  repairLibraryTrack: (trackId) => ipcRenderer.invoke('library:repair-track', trackId) as Promise<LibrarySnapshot>,
  forgetMissingTrack: (trackId) => ipcRenderer.invoke('library:forget-missing-track', trackId) as Promise<LibrarySnapshot>,
  resolveLibraryGrouping: (groupId, resolution) => ipcRenderer.invoke('library:resolve-grouping', groupId, resolution) as Promise<LibrarySnapshot>,
  getEnrichmentSettings: () => ipcRenderer.invoke('enrichment:get-settings') as Promise<EnrichmentSettings>,
  setEnrichmentEnabled: (enabled) => ipcRenderer.invoke('enrichment:set-enabled', enabled) as Promise<EnrichmentSettings>,
  getEnrichmentCacheInfo: () => ipcRenderer.invoke('enrichment:cache-info') as Promise<EnrichmentCacheInfo>,
  clearEnrichmentCache: () => ipcRenderer.invoke('enrichment:clear-cache') as Promise<EnrichmentCacheInfo>,
  searchArtwork: (albumId) => ipcRenderer.invoke('enrichment:search', albumId) as Promise<ArtworkSearchResult>,
  approveArtwork: (albumId, candidateId) => ipcRenderer.invoke('enrichment:approve', albumId, candidateId) as Promise<LibrarySnapshot>,
  restoreLocalArtwork: (albumId) => ipcRenderer.invoke('enrichment:restore-local-artwork', albumId) as Promise<LibrarySnapshot>,
  updateAlbumAppearance: (albumId, appearance) => ipcRenderer.invoke('appearance:update', albumId, appearance) as Promise<LibrarySnapshot>,
  chooseAlbumAppearanceImage: (albumId) => ipcRenderer.invoke('appearance:choose-image', albumId) as Promise<LibrarySnapshot>,
  exportDiagnostics: () => ipcRenderer.invoke('diagnostics:export') as Promise<{ canceled: boolean; filePath?: string }>,
  listMixtapes: () => ipcRenderer.invoke('mixtape:list') as Promise<PersistedMixtapeRecord[]>,
  saveMixtape: (record) => ipcRenderer.invoke('mixtape:save', record) as Promise<void>,
  deleteMixtape: (tapeId) => ipcRenderer.invoke('mixtape:delete', tapeId) as Promise<void>,
  openVisualizerWindow: () => ipcRenderer.invoke('window:open-visualizer') as Promise<void>,
  configureTransport: (tracks, startIndex) => ipcRenderer.invoke('transport:configure', tracks, startIndex) as Promise<NativeTransportStatus>,
  playTransport: () => ipcRenderer.invoke('transport:play') as Promise<NativeTransportStatus>,
  pauseTransport: () => ipcRenderer.invoke('transport:pause') as Promise<NativeTransportStatus>,
  stopTransport: () => ipcRenderer.invoke('transport:stop') as Promise<NativeTransportStatus>,
  seekTransport: (positionMs) => ipcRenderer.invoke('transport:seek', positionMs) as Promise<NativeTransportStatus>,
  selectTransportTrack: (index) => ipcRenderer.invoke('transport:select-track', index) as Promise<NativeTransportStatus>,
  setTransportGain: (volume, balance) => ipcRenderer.invoke('transport:set-gain', volume, balance) as Promise<NativeTransportStatus>,
  getTransportStatus: () => ipcRenderer.invoke('transport:status') as Promise<NativeTransportStatus>,
  listOutputDevices: () => ipcRenderer.invoke('transport:list-devices') as Promise<{ devices: NativeOutputDevice[]; selectedDeviceId: string }>,
  selectOutputDevice: (deviceId) => ipcRenderer.invoke('transport:select-device', deviceId) as Promise<NativeTransportStatus>,
  restartNativeTransportForTest: () => ipcRenderer.invoke('transport:test-restart') as Promise<void>,
  getUpdateStatus: () => ipcRenderer.invoke('updates:status') as Promise<UpdateStatus>,
  checkForUpdates: () => ipcRenderer.invoke('updates:check') as Promise<UpdateStatus>,
  downloadUpdate: () => ipcRenderer.invoke('updates:download') as Promise<UpdateStatus>,
  installUpdate: () => ipcRenderer.invoke('updates:install') as Promise<void>,
  onUpdateStatus: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, status: UpdateStatus): void => callback(status)
    ipcRenderer.on('updates:status', listener)
    return () => ipcRenderer.removeListener('updates:status', listener)
  },
  onLibraryChanged: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, snapshot: LibrarySnapshot): void => callback(snapshot)
    ipcRenderer.on('library:changed', listener)
    return () => ipcRenderer.removeListener('library:changed', listener)
  }
}

contextBridge.exposeInMainWorld('tapeDesktop', api)
