// @vitest-environment node
import { mkdtemp, mkdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { canonicalizeLibraryRoot } from './library'

const cleanup: string[] = []

afterEach(async () => {
  await Promise.all(cleanup.splice(0).map((path) => rm(path, { recursive: true, force: true })))
})

describe('library root boundaries', () => {
  it('canonicalizes an existing library directory', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'tape-root-'))
    cleanup.push(parent)
    const library = join(parent, 'library')
    await mkdir(library)
    await expect(canonicalizeLibraryRoot(join(parent, '.', 'library'))).resolves.toBe(library)
  })

  it('rejects files and missing paths as library roots', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'tape-root-'))
    cleanup.push(parent)
    const file = join(parent, 'track.wav')
    await writeFile(file, 'not audio')
    await expect(canonicalizeLibraryRoot(file)).rejects.toThrow('Library roots must be folders')
    await expect(canonicalizeLibraryRoot(join(parent, 'missing'))).rejects.toThrow()
  })

  it('resolves a selected directory link to its canonical target', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'tape-root-'))
    cleanup.push(parent)
    const target = join(parent, 'target')
    const link = join(parent, 'linked-library')
    await mkdir(target)
    await symlink(target, link, process.platform === 'win32' ? 'junction' : 'dir')
    await expect(canonicalizeLibraryRoot(link)).resolves.toBe(target)
  })
})
