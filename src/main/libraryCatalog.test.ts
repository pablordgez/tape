// @vitest-environment node
import { copyFile, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { fingerprintMediaFile, LibraryCatalog, type CatalogCandidate } from './libraryCatalog'

const directories: string[] = []
afterEach(async () => {
  await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })))
})

describe('versioned media catalog', () => {
  it('checkpoints and preserves a pre-migration database for release rollback', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-catalog-migration-'))
    directories.push(directory)
    const databasePath = join(directory, 'library.sqlite3')
    const original = new LibraryCatalog(databasePath)
    original.replaceRoots([{ id: 'root-before-migration', path: directory, name: 'Preserved music' }])
    original.saveAlbumAppearance('album-before-migration', {
      presetId: 'custom', primaryColor: '#112233', secondaryColor: '#445566', paperColor: '#eee4cc',
      imageMode: 'bordered', typography: 'mono', wear: 0.3
    })
    original.close()
    const oldDatabase = new DatabaseSync(databasePath)
    oldDatabase.exec('DROP TABLE mixtapes; DELETE FROM schema_migrations WHERE version = 4; PRAGMA user_version = 3;')
    oldDatabase.close()

    const migrated = new LibraryCatalog(databasePath)
    expect(migrated.schemaVersion).toBe(4)
    migrated.close()
    const backupPath = `${databasePath}.schema-3.bak`
    expect((await stat(backupPath)).size).toBeGreaterThan(0)
    const backupBytes = await readFile(backupPath)

    await copyFile(backupPath, databasePath)
    const restored = new LibraryCatalog(databasePath)
    expect(restored.schemaVersion).toBe(4)
    expect(restored.loadRoots()).toEqual([directory])
    expect(restored.albumAppearance('album-before-migration')).toMatchObject({ primaryColor: '#112233', imageMode: 'bordered', wear: 0.3 })
    expect(restored.mixtapes()).toEqual([])
    restored.close()
    expect(await readFile(backupPath)).toEqual(backupBytes)
  })

  it('keeps identity through a move, retains missing media, and never changes source bytes or mtime', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-catalog-'))
    directories.push(directory)
    const databasePath = join(directory, 'library.sqlite3')
    const originalPath = join(directory, 'original.flac')
    const movedPath = join(directory, 'moved.flac')
    const bytes = Buffer.alloc(300_000)
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = index % 251
    await writeFile(originalPath, bytes)
    const before = await stat(originalPath)
    const fingerprint = await fingerprintMediaFile(originalPath)
    const afterFingerprint = await stat(originalPath)
    expect(afterFingerprint.mtimeMs).toBe(before.mtimeMs)
    expect(await fingerprintMediaFile(originalPath)).toEqual(fingerprint)

    const catalog = new LibraryCatalog(databasePath)
    expect(catalog.schemaVersion).toBe(4)
    const rootId = 'root-1'
    catalog.replaceRoots([{ id: rootId, path: directory, name: 'Library' }])
    const candidate = (filePath: string, title = 'Stable track'): CatalogCandidate => ({
      ...fingerprint,
      pathKey: resolve(filePath).toLocaleLowerCase(),
      filePath,
      rootId,
      metadataJson: JSON.stringify({ title })
    })
    const [first] = catalog.reconcile([candidate(originalPath)], new Set([rootId]))
    expect(first?.status).toBe('available')
    const stableId = first!.id
    const appearance = catalog.saveAlbumAppearance('album-1', {
      presetId: 'custom', primaryColor: '#112233', secondaryColor: '#334455', paperColor: '#eee4cc',
      imageMode: 'behind-text', typography: 'editorial', wear: 0.4, customImageFile: 'album-1.png',
      craft: { version: 2, background: '#ffffff', transparent: true, layers: [{ id: 'paper', kind: 'paper', name: 'Paper', color: '#f0e4c8', pattern: 'kraft', x: 20, y: 30, width: 200, height: 120, rotation: 3, opacity: 1, visible: true }] }
    })
    expect(appearance).toMatchObject({ primaryColor: '#112233', customImageFile: 'album-1.png' })
    catalog.saveGroupingOverride('group-1', 'separate-by-folder')
    expect(catalog.groupingOverrides().get('group-1')).toBe('separate-by-folder')
    catalog.saveMixtape({
      tape: { id: 'mix-1', title: 'Night drive', profileId: 'C90', sides: { A: [], B: [] }, artwork: { version: 1, background: '#ffffff', layers: [] }, sourceAlbumId: null, createdAt: '2026-01-01', updatedAt: '2026-01-02' },
      history: { past: [], future: [] }
    })
    expect(catalog.mixtapes()[0]?.tape.title).toBe('Night drive')

    await rename(originalPath, movedPath)
    const [moved] = catalog.reconcile([candidate(movedPath, 'Filename-derived changed title')], new Set([rootId]))
    expect(moved).toMatchObject({ id: stableId, status: 'available', filePath: movedPath })
    expect(JSON.parse(moved!.metadataJson)).toEqual({ title: 'Stable track' })
    expect(await fingerprintMediaFile(movedPath)).toMatchObject({ fingerprint: fingerprint.fingerprint })

    const [missing] = catalog.reconcile([], new Set([rootId]))
    expect(missing).toMatchObject({ id: stableId, status: 'missing', filePath: movedPath })
    expect(missing?.missingSince).toBeTruthy()
    catalog.close()

    const reopened = new LibraryCatalog(databasePath)
    expect(reopened.schemaVersion).toBe(4)
    expect(reopened.loadRoots()).toEqual([directory])
    expect(reopened.media(stableId)).toMatchObject({ status: 'missing', fingerprint: fingerprint.fingerprint })
    expect(reopened.albumAppearance('album-1')).toMatchObject({ primaryColor: '#112233', wear: 0.4, customImageFile: 'album-1.png', craft: { version: 2, layers: [{ kind: 'paper', pattern: 'kraft' }] } })
    expect(reopened.groupingOverrides().get('group-1')).toBe('separate-by-folder')
    expect(reopened.mixtapes()[0]?.tape.id).toBe('mix-1')
    reopened.deleteMixtape('mix-1')
    expect(reopened.mixtapes()).toHaveLength(0)
    expect(reopened.removeMissing(stableId)).toBe(true)
    expect(reopened.media(stableId)).toBeUndefined()
    reopened.close()
  })

  it('does not guess when identical missing files make a move ambiguous', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'tape-catalog-ambiguous-'))
    directories.push(directory)
    const catalog = new LibraryCatalog(join(directory, 'library.sqlite3'))
    const rootId = 'root-1'
    const fingerprint = 'same-fingerprint'
    const make = (name: string): CatalogCandidate => ({
      fingerprint, pathKey: name, filePath: name, rootId, sizeBytes: 10, mtimeMs: 1, metadataJson: '{}'
    })
    const initial = catalog.reconcile([make('one'), make('two')], new Set([rootId]))
    catalog.reconcile([], new Set([rootId]))
    const replacement = catalog.reconcile([make('new-location')], new Set([rootId])).find((item) => item.status === 'available')
    expect(initial.map((item) => item.id)).not.toContain(replacement?.id)
    catalog.close()
  })
})
