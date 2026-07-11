// @vitest-environment node
import { mkdir, mkdtemp, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { LibrarySnapshot } from '../shared/library'
import { LibraryManager } from './library'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

function silentWav(): Buffer {
  const sampleRate = 8_000
  const samples = Buffer.alloc(sampleRate, 128)
  const buffer = Buffer.alloc(44 + samples.length)
  buffer.write('RIFF', 0)
  buffer.writeUInt32LE(36 + samples.length, 4)
  buffer.write('WAVE', 8)
  buffer.write('fmt ', 12)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(sampleRate, 24)
  buffer.writeUInt32LE(sampleRate, 28)
  buffer.writeUInt16LE(1, 32)
  buffer.writeUInt16LE(8, 34)
  buffer.write('data', 36)
  buffer.writeUInt32LE(samples.length, 40)
  samples.copy(buffer, 44)
  return buffer
}

describe('incremental cancel-safe library scans', () => {
  it('reuses unchanged metadata, reports phases, and preserves the prior snapshot when canceled', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-scan-'))
    directories.push(directory)
    const userData = join(directory, 'profile')
    const root = join(directory, 'music')
    await mkdir(userData, { recursive: true })
    await mkdir(root, { recursive: true })
    const source = join(root, 'Stable Album.wav')
    const bytes = silentWav()
    await writeFile(source, bytes)

    const observed: LibrarySnapshot[] = []
    const manager = new LibraryManager(userData, (snapshot) => observed.push(snapshot))
    await manager.initialize()
    const initial = await manager.addRoots([root])
    expect(initial.albums).toHaveLength(1)
    expect(observed.some((snapshot) => snapshot.scanProgress?.phase === 'discovering')).toBe(true)
    expect(observed.some((snapshot) => snapshot.scanProgress?.phase === 'metadata')).toBe(true)
    expect(observed.some((snapshot) => snapshot.scanProgress?.phase === 'reconciling')).toBe(true)

    const sourceStat = await stat(source)
    await writeFile(source, Buffer.alloc(bytes.length))
    await utimes(source, sourceStat.atime, sourceStat.mtime)
    const incrementallyReused = await manager.rescan()
    expect(incrementallyReused.albums[0]?.tracks[0]?.title).toBe('Stable Album')
    expect(incrementallyReused.issues).toHaveLength(0)

    const scan = manager.rescan()
    const canceled = await manager.cancelScan()
    expect(await scan).toEqual(canceled)
    expect(canceled).toMatchObject({ scanning: false, scanProgress: undefined })
    expect(canceled.albums.map((album) => album.id)).toEqual(incrementallyReused.albums.map((album) => album.id))
    manager.close()
  })
})
