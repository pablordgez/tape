// Arranca el modo desarrollo. Algunos terminales integrados heredan ELECTRON_RUN_AS_NODE, y con ella Electron no abre ventana.
import { spawn } from 'node:child_process'
delete process.env.ELECTRON_RUN_AS_NODE
spawn('electron-vite', ['dev', ...process.argv.slice(2)], { stdio: 'inherit', shell: true }).on('exit', (c) => process.exit(c ?? 0))
