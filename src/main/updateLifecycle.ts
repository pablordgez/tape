import type { UpdateStatus } from '../shared/update'

export interface UpdateBackend {
  autoDownload: boolean
  autoInstallOnAppQuit: boolean
  on: (event: string, listener: (value: any) => void) => unknown
  checkForUpdates: () => Promise<unknown>
  downloadUpdate: () => Promise<unknown>
  quitAndInstall: (isSilent?: boolean, isForceRunAfter?: boolean) => void
}

export class UpdateLifecycle {
  private status: UpdateStatus

  constructor(
    private readonly currentVersion: string,
    private readonly backend: UpdateBackend,
    private readonly configured: boolean,
    private readonly broadcast: (status: UpdateStatus) => void
  ) {
    this.status = {
      phase: 'unavailable',
      currentVersion,
      message: 'Updates are available from signed release-channel builds.'
    }
  }

  initialize(): void {
    if (!this.configured) return
    this.setStatus({ phase: 'idle', currentVersion: this.currentVersion })
    this.backend.autoDownload = false
    this.backend.autoInstallOnAppQuit = false
    this.backend.on('checking-for-update', () => this.setStatus({ ...this.status, phase: 'checking', message: undefined }))
    this.backend.on('update-available', (info: { version?: string }) => this.setStatus({ phase: 'available', currentVersion: this.currentVersion, availableVersion: info.version }))
    this.backend.on('update-not-available', () => this.setStatus({ phase: 'not-available', currentVersion: this.currentVersion }))
    this.backend.on('download-progress', (progress: { percent?: number }) => this.setStatus({ ...this.status, phase: 'downloading', progressPercent: Math.max(0, Math.min(100, Number(progress.percent) || 0)) }))
    this.backend.on('update-downloaded', (info: { version?: string }) => this.setStatus({ phase: 'downloaded', currentVersion: this.currentVersion, availableVersion: info.version, progressPercent: 100 }))
    this.backend.on('error', (error: Error) => this.setStatus({ ...this.status, phase: 'error', message: error.message.slice(0, 500) }))
  }

  getStatus(): UpdateStatus { return this.status }

  async check(): Promise<UpdateStatus> {
    if (this.status.phase === 'unavailable') return this.status
    await this.backend.checkForUpdates()
    return this.status
  }

  async download(): Promise<UpdateStatus> {
    if (this.status.phase !== 'available') throw new Error('No verified update is ready to download.')
    await this.backend.downloadUpdate()
    return this.status
  }

  install(): void {
    if (this.status.phase !== 'downloaded') throw new Error('No verified update is ready to install.')
    this.backend.quitAndInstall(false, true)
  }

  private setStatus(status: UpdateStatus): void {
    this.status = status
    this.broadcast(status)
  }
}
