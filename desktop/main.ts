import { app, BrowserWindow, dialog, ipcMain, nativeImage, net, protocol, screen, shell, type IpcMainInvokeEvent } from 'electron'
import { createReadStream, mkdirSync, statSync } from 'node:fs'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pathToFileURL } from 'node:url'
import type { Album, ArtCandidate, LibrarySnapshot, Mixtape, Settings, TapeState } from '../shared/types'
import { Library } from './library'
import { fetchImage, searchCovers } from './online'
import { Pictures } from './pictures'
import { Store } from './store'

const TEST = !!process.env.TAPE_TEST
const DEV = process.env.ELECTRON_RENDERER_URL
if (TEST) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
// la música debe poder sonar desde el teclado multimedia sin un clic previo en la página
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')
app.setName('Tape')
app.setPath('userData', process.env.TAPE_DATA ?? join(app.getPath('appData'), 'Tape Room'))

if (!TEST && !app.requestSingleInstanceLock()) app.quit()

protocol.registerSchemesAsPrivileged([{ scheme: 'tape', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } }])

const CORS = { 'Access-Control-Allow-Origin': '*' }
const none = (status = 404) => new Response(null, { status, headers: CORS })

let win: BrowserWindow | null = null
let mini = false
let restore: Electron.Rectangle | null = null

app.whenReady().then(() => {
  const data = app.getPath('userData')
  const artDir = join(data, 'art'), thumbs = join(data, 'thumbs')
  mkdirSync(artDir, { recursive: true })
  mkdirSync(thumbs, { recursive: true })
  const store = new Store(join(data, 'tape.db'))
  const pics = new Pictures(artDir, thumbs)
  const send = (ch: string, ...a: unknown[]) => { if (win && !win.isDestroyed()) win.webContents.send(ch, ...a) }
  const lib = new Library(store, pics, join(import.meta.dirname, '../renderer/demo'), (p) => send('scan', p), (s) => send('library', s))

  const root = join(import.meta.dirname, '../renderer')
  protocol.handle('tape', async (req) => {
    const u = new URL(req.url)
    const path = decodeURIComponent(u.pathname).replace(/^\/+/, '')
    if (u.host === 'app') {
      const f = normalize(join(root, path || 'index.html'))
      if (!f.startsWith(root + sep)) return none(403)
      return net.fetch(pathToFileURL(f).href)
    }
    if (u.host === 'art') {
      const size = Math.min(2048, Math.max(64, Number(u.searchParams.get('s')) || 1024))
      const b = await pics.get(path, size)
      return b ? new Response(new Uint8Array(b), { headers: { ...CORS, 'Content-Type': b[0] === 0x89 ? 'image/png' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'max-age=31536000' } }) : none()
    }
    if (u.host === 'audio') {
      const f = lib.pathOf(path)
      if (!f) return none()
      try { return await ranged(f, req.headers.get('range')) } catch { return none() }
    }
    return none()
  })

  const handle = (ch: string, fn: (e: IpcMainInvokeEvent, ...a: any[]) => unknown) => ipcMain.handle(ch, (e, ...a) => {
    // solo nuestra página, solo el marco principal
    const from = e.senderFrame?.url ?? ''
    if (e.senderFrame !== win?.webContents.mainFrame || !(from.startsWith('tape://app/') || (DEV && from.startsWith(DEV)))) throw new Error('Origen no autorizado')
    return fn(e, ...a)
  })
  const album = (id: string): Album | null => lib.albums().find((a) => a.id === id) ?? null
  const useArt = async (id: string, data: Buffer, source: string) => {
    if (nativeImage.createFromBuffer(data).isEmpty()) throw new Error('No es una imagen que sepamos leer')
    const h = await pics.keep(data)
    store.setPalette(h, await pics.palette(h))
    store.setArt(id, h, source)
    return album(id)
  }
  const images = { properties: ['openFile' as const], filters: [{ name: 'Imagen', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] }

  handle('load', () => lib.snapshot())
  handle('add-folders', async (): Promise<LibrarySnapshot | null> => {
    const r = process.env.TAPE_PICK ? { canceled: false, filePaths: [process.env.TAPE_PICK] } : await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'multiSelections'] })
    if (r.canceled || !r.filePaths.length) return null
    await lib.add(r.filePaths)
    return lib.snapshot()
  })
  handle('add-paths', async (_e, paths: string[]) => {
    const dirs = paths.filter((p) => { try { return typeof p === 'string' && statSync(p).isDirectory() } catch { return false } })
    if (!dirs.length) return null
    await lib.add(dirs)
    return lib.snapshot()
  })
  handle('remove-folder', (_e, p: string) => { lib.remove(p); return lib.snapshot() })
  handle('rescan', async () => { await lib.scan(); return lib.snapshot() })
  handle('cancel-scan', () => lib.cancel())
  handle('save-settings', (_e, s: Partial<Settings>) => store.saveSettings(s))
  handle('save-tape', (_e, id: string, s: TapeState) => store.saveTape(String(id), s))
  handle('save-mixtape', (_e, m: Mixtape) => store.saveMixtape(m))
  handle('delete-mixtape', (_e, id: string) => store.deleteMixtape(id))
  handle('import-image', async () => {
    const r = process.env.TAPE_IMAGE ? { canceled: false, filePaths: [process.env.TAPE_IMAGE] } : await dialog.showOpenDialog(win!, images)
    if (r.canceled || !r.filePaths[0]) return null
    const b = await readFile(r.filePaths[0])
    const s = nativeImage.createFromBuffer(b).getSize()
    if (!s.width) return null
    return { url: `tape://art/${await pics.keep(b)}`, ratio: s.width / s.height }
  })
  handle('set-art', async (_e, id: string, source: 'file' | 'original') => {
    if (source === 'original') { store.setArt(id, null); return album(id) }
    const r = await dialog.showOpenDialog(win!, images)
    return r.canceled || !r.filePaths[0] ? null : useArt(id, await readFile(r.filePaths[0]), 'file')
  })
  handle('search-art', async (_e, id: string) => {
    if (!store.settings().online) throw new Error('La búsqueda en internet está desactivada')
    const a = album(id)
    return a ? searchCovers(a.loose ? '' : a.artist, a.title) : []
  })
  handle('apply-art', async (_e, id: string, c: ArtCandidate) => {
    if (!store.settings().online) throw new Error('La búsqueda en internet está desactivada')
    return useArt(id, await fetchImage(c.full), c.page)
  })
  handle('reveal', (_e, id: string) => { const p = lib.pathOf(id); if (p) shell.showItemInFolder(p) })
  handle('window', (_e, cmd: string) => windowCommand(cmd))

  const [w, h] = (process.env.TAPE_SIZE ?? '1600x900').split('x').map(Number)
  win = new BrowserWindow({
    width: w, height: h, minWidth: 420, minHeight: 300, useContentSize: true, show: false, backgroundColor: '#07090a', autoHideMenuBar: true, title: 'Tape',
    titleBarStyle: 'hidden', ...(process.platform === 'darwin' ? {} : { titleBarOverlay: false }),
    icon: join(import.meta.dirname, '../../build/icon.png'),
    ...(TEST ? { x: -6000, y: 0, skipTaskbar: true } : {}),
    webPreferences: { preload: join(import.meta.dirname, '../preload/preload.cjs'), backgroundThrottling: false, sandbox: true, contextIsolation: true, nodeIntegration: false, spellcheck: false }
  })
  win.removeMenu()
  win.once('ready-to-show', () => { if (TEST) win!.showInactive(); else { if (!process.env.TAPE_SIZE) win!.maximize(); win!.show() } })
  if (TEST) win.webContents.setAudioMuted(true)
  const tell = () => send('window', { mini, fullscreen: win!.isFullScreen(), maximized: win!.isMaximized() })
  for (const e of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen'] as const) win.on(e as 'maximize', tell)
  win.on('closed', () => { win = null })
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\/(musicbrainz|coverartarchive)\.org\//.test(url)) void shell.openExternal(url); return { action: 'deny' } })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.webContents.session.setPermissionRequestHandler((_w, p, cb) => cb(['speaker-selection', 'fullscreen', 'media'].includes(p)))
  if (process.env.TAPE_DEVTOOLS) win.webContents.openDevTools({ mode: 'detach' })
  void win.loadURL(DEV ?? 'tape://app/index.html')
  win.webContents.once('did-finish-load', () => { if (store.folders().length) void lib.scan() })

  function windowCommand(cmd: string) {
    if (!win) return false
    if (cmd === 'minimize') win.minimize()
    if (cmd === 'close') win.close()
    if (cmd === 'maximize') { if (win.isMaximized()) win.unmaximize(); else win.maximize() }
    if (cmd === 'fullscreen') win.setFullScreen(!win.isFullScreen())
    if (cmd === 'mini') {
      if (!mini) {
        restore = win.getNormalBounds()
        const max = win.isMaximized()
        if (win.isFullScreen()) win.setFullScreen(false)
        if (max) win.unmaximize()
        const a = screen.getDisplayMatching(restore).workArea
        win.setAlwaysOnTop(true, 'floating')
        win.setBounds({ width: 460, height: 330, x: a.x + a.width - 484, y: a.y + a.height - 354 }, true)
        if (max) restore = { ...restore, width: -1 }
      } else {
        win.setAlwaysOnTop(false)
        if (restore?.width === -1) win.maximize()
        else if (restore) win.setBounds(restore, true)
      }
      mini = !mini
      tell()
      return mini
    }
    return true
  }
  app.on('second-instance', () => { if (win?.isMinimized()) win.restore(); win?.focus() })
  app.on('will-quit', () => { lib.close(); store.close() })
})
app.on('window-all-closed', () => app.quit())

const MIME: Record<string, string> = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.m4b': 'audio/mp4', '.aac': 'audio/aac', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.opus': 'audio/ogg', '.flac': 'audio/flac', '.wav': 'audio/wav' }

/** Sirve un trozo de archivo. El motor de audio pide rangos para poder rebobinar sin cargarlo entero. */
async function ranged(file: string, range: string | null) {
  const { size } = await stat(file)
  const m = range && /^bytes=(\d*)-(\d*)$/.exec(range)
  let start = 0, end = size - 1
  if (m) {
    if (m[1]) { start = Number(m[1]); if (m[2]) end = Math.min(end, Number(m[2])) }
    else start = Math.max(0, size - Number(m[2]))
    if (start > end) return new Response(null, { status: 416, headers: { ...CORS, 'Content-Range': `bytes */${size}` } })
  }
  const body = Readable.toWeb(createReadStream(file, { start, end, highWaterMark: 256 * 1024 })) as ReadableStream
  return new Response(body, {
    status: m ? 206 : 200,
    headers: { ...CORS, 'Access-Control-Expose-Headers': 'Content-Range, Content-Length, Accept-Ranges', 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Content-Length': String(end - start + 1), ...(m ? { 'Content-Range': `bytes ${start}-${end}/${size}` } : {}) }
  })
}
