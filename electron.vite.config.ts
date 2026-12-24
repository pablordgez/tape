import { defineConfig } from 'electron-vite'
import { resolve } from 'node:path'

const at = (p: string) => resolve(import.meta.dirname, p)

export default defineConfig({
  main: {
    build: { externalizeDeps: { exclude: ['music-metadata'] }, rollupOptions: { input: { main: at('desktop/main.ts'), scanner: at('desktop/scanner.ts') } } },
    resolve: { alias: { '@shared': at('shared') } }
  },
  preload: {
    build: { rollupOptions: { input: { preload: at('desktop/preload.ts') }, output: { format: 'cjs', entryFileNames: '[name].cjs' } } },
    resolve: { alias: { '@shared': at('shared') } }
  },
  renderer: {
    root: at('room'),
    build: { rollupOptions: { input: at('room/index.html') }, target: 'esnext', assetsInlineLimit: 0 },
    resolve: { alias: { '@shared': at('shared') } },
    worker: { format: 'es' }
  }
})
