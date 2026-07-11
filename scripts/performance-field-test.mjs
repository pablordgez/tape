import { _electron as electron } from 'playwright'
import { mkdir, rm, writeFile } from 'node:fs/promises'
import { performance } from 'node:perf_hooks'
import { resolve } from 'node:path'

const albumCount = Number(process.env.TAPE_PERFORMANCE_ALBUMS ?? 50_000)
const executablePath = resolve(process.env.TAPE_FIELD_EXECUTABLE ?? 'release/win-unpacked/Tape.exe')
const profileRoot = resolve('output', 'performance-field-test', `${process.platform}-${process.arch}`)
const evidencePath = resolve('.artifacts', 'performance', `${process.platform}-${process.arch}.json`)
const assert = (condition, message) => { if (!condition) throw new Error(message) }

await rm(profileRoot, { recursive: true, force: true })
await mkdir(profileRoot, { recursive: true })
await mkdir(resolve('.artifacts', 'performance'), { recursive: true })

const application = await electron.launch({
  executablePath,
  args: [],
  env: { ...process.env, TAPE_USER_DATA_DIR: profileRoot }
})

try {
  const page = await application.firstWindow({ timeout: 20_000 })
  page.setDefaultTimeout(30_000)
  await page.getByRole('button', { name: 'Skip first-run guide' }).click()
  await page.waitForSelector('.library-onboarding')
  await page.evaluate(() => {
    window.__tapeLongTasks = []
    new PerformanceObserver((list) => {
      window.__tapeLongTasks.push(...list.getEntries().map((entry) => ({ startTime: entry.startTime, duration: entry.duration })))
    }).observe({ type: 'longtask', buffered: true })
  })

  const loadStartedAt = performance.now()
  await application.evaluate(({ BrowserWindow }, count) => {
    const albums = Array.from({ length: count }, (_, index) => {
      const suffix = String(index).padStart(5, '0')
      return {
        id: `performance-album-${suffix}`,
        title: `Album ${suffix}`,
        artist: `Artist ${String(Math.floor(index / 10)).padStart(4, '0')}`,
        year: 1980 + (index % 45),
        palette: ['#b65a37', '#2b2520', '#e1d2ad'],
        catalog: `PERF-${suffix}`,
        tracks: [{
          id: `performance-track-${suffix}`,
          title: `Track ${suffix}`,
          artist: `Artist ${String(Math.floor(index / 10)).padStart(4, '0')}`,
          album: `Album ${suffix}`,
          albumArtist: `Artist ${String(Math.floor(index / 10)).padStart(4, '0')}`,
          durationMs: 180_000,
          trackNumber: 1,
          discNumber: 1,
          format: 'flac',
          playbackMode: 'direct',
          available: true
        }]
      }
    })
    const snapshot = {
      roots: [{ id: 'performance-root', path: '<generated-performance-fixture>', name: 'Performance fixture' }],
      albums,
      issues: [],
      groupingIssues: [],
      scanning: false,
      scannedAt: new Date().toISOString()
    }
    BrowserWindow.getAllWindows()[0]?.webContents.send('library:changed', snapshot)
  }, albumCount)
  await page.waitForFunction((count) => document.querySelector('.album-row')?.getAttribute('data-total-albums') === String(count), albumCount)
  const loadMs = performance.now() - loadStartedAt

  const initialMounted = await page.locator('.album-spine').count()
  assert(initialMounted <= 20, `Initial mounted cassette count must stay bounded; received ${initialMounted}.`)

  const endScrollStartedAt = performance.now()
  await page.locator('.album-row').evaluate((row) => {
    row.scrollLeft = row.scrollWidth - row.clientWidth
    row.dispatchEvent(new Event('scroll'))
  })
  await page.waitForFunction((count) => Array.from(document.querySelectorAll('.album-spine')).some((spine) => spine.getAttribute('aria-posinset') === String(count)), albumCount)
  const endScrollMs = performance.now() - endScrollStartedAt
  const endMounted = await page.locator('.album-spine').count()
  assert(endMounted <= 20, `End-of-shelf mounted cassette count must stay bounded; received ${endMounted}.`)

  const search = page.locator('.search-field input')
  const searchStartedAt = performance.now()
  await search.fill(`Album ${String(albumCount - 1).padStart(5, '0')}`)
  await page.waitForFunction(() => document.querySelector('.album-row')?.getAttribute('data-total-albums') === '1')
  const searchMs = performance.now() - searchStartedAt
  assert(await page.locator('.album-spine').count() === 1, 'Exact search should render one cassette.')

  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Performance.enable')
  const metrics = await cdp.send('Performance.getMetrics')
  const metric = (name) => metrics.metrics.find((entry) => entry.name === name)?.value
  const renderer = await page.evaluate(() => ({
    longTasks: window.__tapeLongTasks,
    jsHeapUsedBytes: performance.memory?.usedJSHeapSize,
    jsHeapTotalBytes: performance.memory?.totalJSHeapSize
  }))
  const worstLongTaskMs = Math.max(0, ...renderer.longTasks.map((task) => task.duration))
  const evidence = {
    schemaVersion: 1,
    capturedAt: new Date().toISOString(),
    platform: process.platform,
    architecture: process.arch,
    packagedExecutable: executablePath,
    albumCount,
    trackCount: albumCount,
    loadMs: Math.round(loadMs),
    endScrollMs: Math.round(endScrollMs),
    exactSearchMs: Math.round(searchMs),
    mountedCassettes: { initial: initialMounted, end: endMounted, exactSearch: 1 },
    longTasks: { count: renderer.longTasks.length, worstMs: Math.round(worstLongTaskMs) },
    rendererMemory: {
      jsHeapUsedBytes: renderer.jsHeapUsedBytes,
      jsHeapTotalBytes: renderer.jsHeapTotalBytes,
      cdpJsHeapUsedBytes: metric('JSHeapUsedSize'),
      cdpDomNodes: metric('Nodes'),
      cdpDocuments: metric('Documents')
    },
    sourceMediaTouched: false
  }
  await writeFile(evidencePath, `${JSON.stringify(evidence, null, 2)}\n`, 'utf8')
  console.log(`Packaged ${albumCount.toLocaleString()}-album performance field test passed. Evidence: ${evidencePath}`)
} finally {
  await application.close()
}
