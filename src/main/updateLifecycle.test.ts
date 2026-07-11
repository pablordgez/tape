// @vitest-environment node
import { EventEmitter } from 'node:events'
import { describe, expect, it, vi } from 'vitest'
import { UpdateLifecycle, type UpdateBackend } from './updateLifecycle'

class FakeUpdater extends EventEmitter implements UpdateBackend {
  autoDownload = true
  autoInstallOnAppQuit = true
  checkForUpdates = vi.fn(async () => undefined)
  downloadUpdate = vi.fn(async () => undefined)
  quitAndInstall = vi.fn()
}

describe('manual signed-update lifecycle', () => {
  it('does not contact an update service when no signed channel is configured', async () => {
    const backend = new FakeUpdater()
    const broadcast = vi.fn()
    const lifecycle = new UpdateLifecycle('1.0.0', backend, false, broadcast)
    lifecycle.initialize()
    expect((await lifecycle.check()).phase).toBe('unavailable')
    expect(backend.checkForUpdates).not.toHaveBeenCalled()
    expect(broadcast).not.toHaveBeenCalled()
  })

  it('keeps check, download, and install as separate guarded user actions', async () => {
    const backend = new FakeUpdater()
    const lifecycle = new UpdateLifecycle('1.0.0', backend, true, vi.fn())
    lifecycle.initialize()
    expect(lifecycle.getStatus()).toMatchObject({ phase: 'idle', currentVersion: '1.0.0' })
    expect(backend.autoDownload).toBe(false)
    expect(backend.autoInstallOnAppQuit).toBe(false)

    await expect(lifecycle.download()).rejects.toThrow('No verified update')
    expect(() => lifecycle.install()).toThrow('No verified update')
    await lifecycle.check()
    expect(backend.checkForUpdates).toHaveBeenCalledOnce()
    expect(backend.downloadUpdate).not.toHaveBeenCalled()

    backend.emit('update-available', { version: '1.0.1' })
    expect(lifecycle.getStatus()).toMatchObject({ phase: 'available', availableVersion: '1.0.1' })
    await lifecycle.download()
    expect(backend.downloadUpdate).toHaveBeenCalledOnce()
    expect(backend.quitAndInstall).not.toHaveBeenCalled()

    backend.emit('download-progress', { percent: 120 })
    expect(lifecycle.getStatus()).toMatchObject({ phase: 'downloading', progressPercent: 100 })
    backend.emit('update-downloaded', { version: '1.0.1' })
    lifecycle.install()
    expect(backend.quitAndInstall).toHaveBeenCalledWith(false, true)
  })

  it('broadcasts bounded errors and a no-update result', () => {
    const backend = new FakeUpdater()
    const broadcast = vi.fn()
    const lifecycle = new UpdateLifecycle('1.0.0', backend, true, broadcast)
    lifecycle.initialize()
    backend.emit('update-not-available')
    expect(lifecycle.getStatus().phase).toBe('not-available')
    backend.emit('error', new Error('x'.repeat(700)))
    expect(lifecycle.getStatus()).toMatchObject({ phase: 'error' })
    expect(lifecycle.getStatus().message).toHaveLength(500)
    expect(broadcast).toHaveBeenLastCalledWith(lifecycle.getStatus())
  })
})
