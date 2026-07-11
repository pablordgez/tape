import { app, BrowserWindow } from 'electron'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import electronUpdater from 'electron-updater'
import type { UpdateStatus } from '../shared/update'
import { UpdateLifecycle, type UpdateBackend } from './updateLifecycle'

const { autoUpdater } = electronUpdater

export class UpdateController {
  private lifecycle = this.createLifecycle(false)

  initialize(): void {
    const configured = app.isPackaged && (existsSync(join(process.resourcesPath, 'app-update.yml')) || process.env.TAPE_TEST_UPDATER === '1')
    this.lifecycle = this.createLifecycle(configured)
    this.lifecycle.initialize()
  }

  getStatus(): UpdateStatus { return this.lifecycle.getStatus() }
  check(): Promise<UpdateStatus> { return this.lifecycle.check() }
  download(): Promise<UpdateStatus> { return this.lifecycle.download() }
  install(): void { this.lifecycle.install() }

  private createLifecycle(configured: boolean): UpdateLifecycle {
    return new UpdateLifecycle(app.getVersion(), autoUpdater as unknown as UpdateBackend, configured, (status) => {
      BrowserWindow.getAllWindows().forEach((window) => {
        if (!window.isDestroyed()) window.webContents.send('updates:status', status)
      })
    })
  }
}
