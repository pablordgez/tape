import { createHash, randomUUID } from 'node:crypto'
import { open, stat } from 'node:fs/promises'
import { copyFileSync, existsSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import type { AlbumAppearanceInput, GroupingResolution } from '../shared/library'
import type { PersistedMixtapeRecord } from '../shared/mixtape'

const FINGERPRINT_BYTES = 128 * 1024
const SCHEMA_VERSION = 4

export interface StoredAlbumAppearance extends AlbumAppearanceInput {
  customImageFile?: string
  updatedAt: string
}

export interface CatalogCandidate {
  preferredId?: string
  fingerprint: string
  pathKey: string
  filePath: string
  rootId: string
  sizeBytes: number
  mtimeMs: number
  metadataJson: string
}

export interface CatalogIdentity extends CatalogCandidate {
  id: string
  status: 'available' | 'missing'
  missingSince?: string
}

interface CatalogRow {
  id: string
  fingerprint: string
  path_key: string
  file_path: string
  root_id: string
  size_bytes: number
  mtime_ms: number
  status: 'available' | 'missing'
  missing_since: string | null
  metadata_json: string
}

export async function fingerprintMediaFile(filePath: string): Promise<{ fingerprint: string; sizeBytes: number; mtimeMs: number }> {
  const fileStat = await stat(filePath)
  const handle = await open(filePath, 'r')
  try {
    const hash = createHash('sha256')
    hash.update(`tape-fingerprint-v1\0${fileStat.size}\0`)
    const headLength = Math.min(FINGERPRINT_BYTES, fileStat.size)
    const head = Buffer.allocUnsafe(headLength)
    if (headLength) {
      const { bytesRead } = await handle.read(head, 0, headLength, 0)
      hash.update(head.subarray(0, bytesRead))
    }
    if (fileStat.size > FINGERPRINT_BYTES) {
      const tailLength = Math.min(FINGERPRINT_BYTES, fileStat.size - headLength)
      const tail = Buffer.allocUnsafe(tailLength)
      const { bytesRead } = await handle.read(tail, 0, tailLength, Math.max(headLength, fileStat.size - tailLength))
      hash.update(tail.subarray(0, bytesRead))
    }
    return { fingerprint: hash.digest('hex'), sizeBytes: fileStat.size, mtimeMs: fileStat.mtimeMs }
  } finally {
    await handle.close()
  }
}

export class LibraryCatalog {
  private readonly database: DatabaseSync

  constructor(databasePath: string) {
    this.database = new DatabaseSync(databasePath, { timeout: 5_000 })
    this.database.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;')
    const previousVersion = this.schemaVersion
    if (previousVersion > 0 && previousVersion < SCHEMA_VERSION) {
      this.database.exec('PRAGMA wal_checkpoint(TRUNCATE)')
      const backupPath = `${databasePath}.schema-${previousVersion}.bak`
      if (!existsSync(backupPath)) copyFileSync(databasePath, backupPath)
    }
    this.migrate()
  }

  get schemaVersion(): number {
    const row = this.database.prepare('PRAGMA user_version').get() as { user_version: number }
    return row.user_version
  }

  loadRoots(): string[] {
    return (this.database.prepare('SELECT path FROM library_roots ORDER BY added_at').all() as Array<{ path: string }>).map((row) => row.path)
  }

  replaceRoots(roots: readonly { id: string; path: string; name: string }[]): void {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.database.exec('DELETE FROM library_roots')
      const insert = this.database.prepare('INSERT INTO library_roots (id, path, name, added_at) VALUES (?, ?, ?, ?)')
      const now = new Date().toISOString()
      roots.forEach((root) => insert.run(root.id, root.path, root.name, now))
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  removeRoot(rootId: string): void {
    this.database.exec('BEGIN IMMEDIATE')
    try {
      this.database.prepare('DELETE FROM media_files WHERE root_id = ?').run(rootId)
      this.database.prepare('DELETE FROM library_roots WHERE id = ?').run(rootId)
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }
  }

  media(trackId: string): CatalogIdentity | undefined {
    const row = this.database.prepare('SELECT * FROM media_files WHERE id = ?').get(trackId) as CatalogRow | undefined
    return row ? this.mapRow(row) : undefined
  }

  mediaByPath(pathKey: string): CatalogIdentity | undefined {
    const row = this.database.prepare('SELECT * FROM media_files WHERE path_key = ?').get(pathKey) as CatalogRow | undefined
    return row ? this.mapRow(row) : undefined
  }

  removeMissing(trackId: string): boolean {
    const result = this.database.prepare("DELETE FROM media_files WHERE id = ? AND status = 'missing'").run(trackId)
    return Number(result.changes) > 0
  }

  albumAppearance(albumId: string): StoredAlbumAppearance | undefined {
    const row = this.database.prepare('SELECT document_json, updated_at FROM album_appearances WHERE album_id = ?').get(albumId) as { document_json: string; updated_at: string } | undefined
    if (!row) return undefined
    try {
      return { ...(JSON.parse(row.document_json) as AlbumAppearanceInput & { customImageFile?: string }), updatedAt: row.updated_at }
    } catch {
      return undefined
    }
  }

  saveAlbumAppearance(albumId: string, appearance: AlbumAppearanceInput & { customImageFile?: string }): StoredAlbumAppearance {
    const updatedAt = new Date().toISOString()
    this.database.prepare(`
      INSERT INTO album_appearances (album_id, document_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(album_id) DO UPDATE SET document_json = excluded.document_json, updated_at = excluded.updated_at
    `).run(albumId, JSON.stringify(appearance), updatedAt)
    return { ...appearance, updatedAt }
  }

  groupingOverrides(): Map<string, GroupingResolution> {
    const rows = this.database.prepare('SELECT group_id, resolution FROM grouping_overrides').all() as Array<{ group_id: string; resolution: GroupingResolution }>
    return new Map(rows.map((row) => [row.group_id, row.resolution]))
  }

  saveGroupingOverride(groupId: string, resolution: GroupingResolution): void {
    this.database.prepare(`
      INSERT INTO grouping_overrides (group_id, resolution, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(group_id) DO UPDATE SET resolution = excluded.resolution, updated_at = excluded.updated_at
    `).run(groupId, resolution, new Date().toISOString())
  }

  mixtapes(): PersistedMixtapeRecord[] {
    const rows = this.database.prepare('SELECT document_json FROM mixtapes ORDER BY updated_at DESC').all() as Array<{ document_json: string }>
    return rows.flatMap((row) => {
      try { return [JSON.parse(row.document_json) as PersistedMixtapeRecord] } catch { return [] }
    })
  }

  saveMixtape(record: PersistedMixtapeRecord): void {
    this.database.prepare(`
      INSERT INTO mixtapes (id, document_json, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET document_json = excluded.document_json, updated_at = excluded.updated_at
    `).run(record.tape.id, JSON.stringify(record), record.tape.updatedAt)
  }

  deleteMixtape(tapeId: string): void {
    this.database.prepare('DELETE FROM mixtapes WHERE id = ?').run(tapeId)
  }

  reconcile(candidates: readonly CatalogCandidate[], activeRootIds: ReadonlySet<string>): CatalogIdentity[] {
    const existing = this.database.prepare('SELECT * FROM media_files').all() as unknown as CatalogRow[]
    const byPath = new Map(existing.map((row) => [row.path_key, row]))
    const byFingerprint = new Map<string, CatalogRow[]>()
    existing.forEach((row) => {
      const matches = byFingerprint.get(row.fingerprint)
      if (matches) matches.push(row)
      else byFingerprint.set(row.fingerprint, [row])
    })
    const discoveredPaths = new Set(candidates.map((candidate) => candidate.pathKey))
    const claimedIds = new Set<string>()
    const scanTime = new Date().toISOString()

    this.database.exec('BEGIN IMMEDIATE')
    try {
      const insert = this.database.prepare(`
        INSERT INTO media_files
          (id, fingerprint, path_key, file_path, root_id, size_bytes, mtime_ms, status, missing_since, metadata_json, added_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, 'available', NULL, ?, ?, ?)
      `)
      const update = this.database.prepare(`
        UPDATE media_files SET fingerprint = ?, path_key = ?, file_path = ?, root_id = ?, size_bytes = ?, mtime_ms = ?,
          status = 'available', missing_since = NULL, metadata_json = ?, updated_at = ? WHERE id = ?
      `)

      for (const candidate of candidates) {
        let row = byPath.get(candidate.pathKey)
        let movedMatch = false
        if (row && claimedIds.has(row.id)) row = undefined
        if (!row) {
          const movable = (byFingerprint.get(candidate.fingerprint) ?? []).filter((possible) => (
            !claimedIds.has(possible.id) && !discoveredPaths.has(possible.path_key)
          ))
          if (movable.length === 1) {
            row = movable[0]
            movedMatch = true
          }
        }
        const id = row?.id ?? candidate.preferredId ?? randomUUID()
        claimedIds.add(id)
        if (row) {
          update.run(candidate.fingerprint, candidate.pathKey, candidate.filePath, candidate.rootId, candidate.sizeBytes, candidate.mtimeMs, movedMatch ? row.metadata_json : candidate.metadataJson, scanTime, id)
        } else {
          insert.run(id, candidate.fingerprint, candidate.pathKey, candidate.filePath, candidate.rootId, candidate.sizeBytes, candidate.mtimeMs, candidate.metadataJson, scanTime, scanTime)
        }
      }

      const markMissing = this.database.prepare(`
        UPDATE media_files SET status = 'missing', missing_since = COALESCE(missing_since, ?), updated_at = ? WHERE id = ?
      `)
      existing.forEach((row) => {
        if (activeRootIds.has(row.root_id) && !claimedIds.has(row.id)) markMissing.run(scanTime, scanTime, row.id)
      })
      this.database.exec('COMMIT')
    } catch (error) {
      this.database.exec('ROLLBACK')
      throw error
    }

    return (this.database.prepare('SELECT * FROM media_files ORDER BY added_at').all() as unknown as CatalogRow[])
      .filter((row) => activeRootIds.has(row.root_id))
      .map((row) => this.mapRow(row))
  }

  close(): void {
    this.database.close()
  }

  private mapRow(row: CatalogRow): CatalogIdentity {
    return {
      id: row.id,
      fingerprint: row.fingerprint,
      pathKey: row.path_key,
      filePath: row.file_path,
      rootId: row.root_id,
      sizeBytes: row.size_bytes,
      mtimeMs: row.mtime_ms,
      status: row.status,
      missingSince: row.missing_since ?? undefined,
      metadataJson: row.metadata_json
    }
  }

  private migrate(): void {
    this.database.exec(`
      CREATE TABLE IF NOT EXISTS schema_migrations (
        version INTEGER PRIMARY KEY,
        applied_at TEXT NOT NULL
      ) STRICT;
    `)
    const version = (this.database.prepare('PRAGMA user_version').get() as { user_version: number }).user_version
    if (version < 1) {
      this.database.exec('BEGIN IMMEDIATE')
      try {
        this.database.exec(`
          CREATE TABLE library_roots (
            id TEXT PRIMARY KEY,
            path TEXT NOT NULL UNIQUE,
            name TEXT NOT NULL,
            added_at TEXT NOT NULL
          ) STRICT;
          CREATE TABLE media_files (
            id TEXT PRIMARY KEY,
            fingerprint TEXT NOT NULL,
            path_key TEXT NOT NULL UNIQUE,
            file_path TEXT NOT NULL,
            root_id TEXT NOT NULL,
            size_bytes INTEGER NOT NULL,
            mtime_ms REAL NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('available', 'missing')),
            missing_since TEXT,
            metadata_json TEXT NOT NULL,
            added_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
          CREATE INDEX media_files_fingerprint_idx ON media_files(fingerprint);
          CREATE INDEX media_files_root_status_idx ON media_files(root_id, status);
        `)
        this.database.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, new Date().toISOString())
        this.database.exec('PRAGMA user_version = 1; COMMIT')
      } catch (error) {
        this.database.exec('ROLLBACK')
        throw error
      }
    }
    if (this.schemaVersion < 2) {
      this.database.exec('BEGIN IMMEDIATE')
      try {
        this.database.exec(`
          CREATE TABLE album_appearances (
            album_id TEXT PRIMARY KEY,
            document_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
        `)
        this.database.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(2, new Date().toISOString())
        this.database.exec('PRAGMA user_version = 2; COMMIT')
      } catch (error) {
        this.database.exec('ROLLBACK')
        throw error
      }
    }
    if (this.schemaVersion < 3) {
      this.database.exec('BEGIN IMMEDIATE')
      try {
        this.database.exec(`
          CREATE TABLE grouping_overrides (
            group_id TEXT PRIMARY KEY,
            resolution TEXT NOT NULL CHECK (resolution IN ('merge', 'separate-by-folder')),
            updated_at TEXT NOT NULL
          ) STRICT;
        `)
        this.database.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(3, new Date().toISOString())
        this.database.exec('PRAGMA user_version = 3; COMMIT')
      } catch (error) {
        this.database.exec('ROLLBACK')
        throw error
      }
    }
    if (this.schemaVersion < 4) {
      this.database.exec('BEGIN IMMEDIATE')
      try {
        this.database.exec(`
          CREATE TABLE mixtapes (
            id TEXT PRIMARY KEY,
            document_json TEXT NOT NULL,
            updated_at TEXT NOT NULL
          ) STRICT;
        `)
        this.database.prepare('INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(4, new Date().toISOString())
        this.database.exec('PRAGMA user_version = 4; COMMIT')
      } catch (error) {
        this.database.exec('ROLLBACK')
        throw error
      }
    }
    if (this.schemaVersion !== SCHEMA_VERSION) throw new Error(`Unsupported Tape library schema version ${this.schemaVersion}.`)
  }
}
