import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { DesktopApi } from '../shared/types'

const on = (ch: string) => (cb: (v: any) => void) => {
  const f = (_: unknown, v: unknown) => cb(v)
  ipcRenderer.on(ch, f)
  return () => { ipcRenderer.off(ch, f) }
}
const ask = (ch: string) => (...a: unknown[]) => ipcRenderer.invoke(ch, ...a)

const api: DesktopApi = {
  platform: process.platform,
  load: ask('load'), addFolders: ask('add-folders'), addPaths: ask('add-paths'), removeFolder: ask('remove-folder'),
  rescan: ask('rescan'), cancelScan: ask('cancel-scan'), saveSettings: ask('save-settings'), saveTape: ask('save-tape'),
  saveMixtape: ask('save-mixtape'), deleteMixtape: ask('delete-mixtape'), importImage: ask('import-image'), setArt: ask('set-art'),
  searchArt: ask('search-art'), applyArt: ask('apply-art'), reveal: ask('reveal'), window: ask('window'),
  pathFor: (f) => webUtils.getPathForFile(f),
  onScan: on('scan'), onLibrary: on('library'), onWindow: on('window')
}
contextBridge.exposeInMainWorld('tape', api)
