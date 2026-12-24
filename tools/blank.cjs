// Ventana en blanco fuera de pantalla: la usan las herramientas que dibujan con canvas.
const { app, BrowserWindow } = require('electron')
app.whenReady().then(() => { const w = new BrowserWindow({ x: -6000, y: 0, width: 1000, height: 1000, show: false, skipTaskbar: true }); w.showInactive(); w.loadURL('about:blank') })
app.on('window-all-closed', () => app.quit())
