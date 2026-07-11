import { app } from 'electron'
import { writeFile } from 'node:fs/promises'
import { arch, freemem, homedir, platform, release, totalmem } from 'node:os'
import type { LibrarySnapshot } from '../shared/library'

interface DiagnosticEvent {
  at: string
  level: 'info' | 'warning' | 'error'
  area: string
  message: string
}

export interface NativeDiagnosticState {
  available: boolean
  running: boolean
  protocolVersion: number
  transportPhase?: string
  selectedOutputDeviceId?: string
  outputDeviceCount?: number
}

const MAX_EVENTS = 250

export class Diagnostics {
  private readonly startedAt = new Date().toISOString()
  private readonly events: DiagnosticEvent[] = []

  record(level: DiagnosticEvent['level'], area: string, message: string): void {
    const safeMessage = message
      .replaceAll(homedir(), '<home>')
      .replace(/[A-Za-z]:\\[^\r\n]*/g, '<local-path>')
      .slice(0, 1_000)
    this.events.push({ at: new Date().toISOString(), level, area: area.slice(0, 60), message: safeMessage })
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS)
  }

  async export(destinationPath: string, snapshot: LibrarySnapshot, native: NativeDiagnosticState): Promise<void> {
    const tracks = snapshot.albums.flatMap((album) => album.tracks)
    const formats = tracks.reduce<Record<string, number>>((counts, track) => {
      counts[track.format] = (counts[track.format] ?? 0) + 1
      return counts
    }, {})
    const document = {
      schemaVersion: 1,
      generatedAt: new Date().toISOString(),
      application: {
        name: app.getName(),
        version: app.getVersion(),
        packaged: app.isPackaged,
        startedAt: this.startedAt,
        electron: process.versions.electron,
        chromium: process.versions.chrome,
        node: process.versions.node
      },
      system: {
        platform: platform(),
        release: release(),
        architecture: arch(),
        memoryBytes: { free: freemem(), total: totalmem() }
      },
      library: {
        rootCount: snapshot.roots.length,
        albumCount: snapshot.albums.length,
        trackCount: tracks.length,
        unavailableTrackCount: tracks.filter((track) => !track.available).length,
        issueCount: snapshot.issues.length,
        scanning: snapshot.scanning,
        scannedAt: snapshot.scannedAt,
        formats
      },
      nativeMedia: native,
      privacy: 'Library paths, track titles, artists, album names, and artwork are intentionally omitted.',
      events: this.events
    }
    await writeFile(destinationPath, `${JSON.stringify(document, null, 2)}\n`, { encoding: 'utf8', mode: 0o600 })
    this.record('info', 'diagnostics', 'Diagnostic report exported.')
  }
}
