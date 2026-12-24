import { app, BrowserWindow } from 'electron'
import { join } from 'node:path'

const TEST = !!process.env.TAPE_TEST
if (TEST) app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')

app.whenReady().then(() => {
  const [w, h] = (process.env.TAPE_SIZE ?? '1600x900').split('x').map(Number)
  const win = new BrowserWindow({
    width: w, height: h, useContentSize: true, show: false, backgroundColor: '#07090a', autoHideMenuBar: true,
    ...(TEST ? { x: -4000, y: 0, skipTaskbar: true, focusable: true } : {}),
    webPreferences: { preload: join(import.meta.dirname, '../preload/preload.cjs'), backgroundThrottling: false, sandbox: true }
  })
  win.once('ready-to-show', () => (TEST ? win.showInactive() : win.show()))
  if (TEST) win.webContents.setAudioMuted(true)
  const url = process.env.ELECTRON_RENDERER_URL
  if (url) void win.loadURL(url)
  else void win.loadFile(join(import.meta.dirname, '../renderer/index.html'))
})
app.on('window-all-closed', () => app.quit())
