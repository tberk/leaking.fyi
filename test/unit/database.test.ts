import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { sql } from 'drizzle-orm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { legacyMigrations } from '../../scripts/legacy-migrations'
import { prepareDatabase } from '../../scripts/prepare-database'
import { RETIRED_NAME_REST_MS } from '../../shared/utils/harbour-office'
import { listRetiredPortNames } from '../../server/utils/founded-ports'
import type { SeaDatabase } from '../../server/database/open'
import { applyMigrations, openDatabase } from '../../server/database/open'
import { createCaptain, deleteCaptain, findCaptain, toCaptain, touchCaptain } from '../../server/utils/captains'

const migrations = readMigrationFiles({
  migrationsFolder: fileURLToPath(new URL('../../server/database/migrations', import.meta.url)),
})

let dir: string
let opened: SeaDatabase[]

function open(path: string, list: MigrationMeta[] = migrations): SeaDatabase {
  const db = openDatabase(path, list)
  opened.push(db)
  return db
}

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-'))
  opened = []
})

afterEach(() => {
  for (const db of opened) {
    if (db.$client.open)
      db.$client.close()
  }
  rmSync(dir, { recursive: true, force: true })
})

describe('openDatabase', () => {
  it('creates the file and its directory, in WAL mode, with every migration applied', () => {
    const path = join(dir, 'data', 'leaking.db')
    const db = open(path)
    expect(existsSync(path)).toBe(true)
    expect(db.$client.pragma('journal_mode', { simple: true })).toBe('wal')
    const tables = db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table' order by name`)
    expect(tables.map(table => table.name)).toEqual(['__drizzle_migrations', 'captains', 'ports', 'retired_port_names', 'scores', 'sqlite_sequence', 'storage', 'trades'])
    expect(db.all(sql`select hash from __drizzle_migrations`)).toHaveLength(migrations.length)
  })

  it('applies nothing twice when it opens the same file again', () => {
    const path = join(dir, 'leaking.db')
    const first = open(path)
    createCaptain(first, { name: 'Salty Gull', port: 'saltwick', now: new Date() })
    first.$client.close()

    const second = open(path)
    expect(applyMigrations(second, migrations)).toBe(0)
    expect(second.all(sql`select hash from __drizzle_migrations`)).toHaveLength(migrations.length)
    expect(second.all(sql`select id from captains`)).toHaveLength(1)
  })

  it('applies a later migration, and only that one', () => {
    const path = join(dir, 'leaking.db')
    open(path).$client.close()
    const later: MigrationMeta = {
      sql: ['CREATE TABLE `later` (`id` integer PRIMARY KEY)'],
      bps: true,
      folderMillis: migrations.at(-1)!.folderMillis + 1,
      hash: 'later',
    }
    const db = open(path, [...migrations, later])
    expect(db.all(sql`select hash from __drizzle_migrations`)).toHaveLength(migrations.length + 1)
  })

  it('applies nothing of a migration that fails, and closes the file', () => {
    const broken: MigrationMeta = { sql: ['CREATE TABLE `fine` (`id` integer)', 'NOT SQL'], bps: true, folderMillis: Date.now(), hash: 'broken' }
    const path = join(dir, 'leaking.db')
    expect(() => openDatabase(path, [...migrations, broken])).toThrow()
    const db = open(path)
    expect(db.all(sql`select name from sqlite_schema where name = 'fine'`)).toEqual([])
  })

  it('opens a database in memory', () => {
    const db = open(':memory:')
    expect(db.all(sql`select id from captains`)).toEqual([])
  })
})

describe('prepared database startup', () => {
  const strict = { requirePrepared: true }

  it('refuses missing paths, memory and zero-byte files without initializing them', () => {
    const path = join(dir, 'ports.db')
    for (const missing of [path, join(dir, 'typo', 'ports.db'), ':memory:'])
      expect(() => openDatabase(missing, migrations, strict)).toThrow()
    expect(existsSync(path)).toBe(false)
    expect(existsSync(join(dir, 'typo'))).toBe(false)
    writeFileSync(path, '')
    expect(() => openDatabase(path, migrations, strict)).toThrow(/prepared/)
    expect(readFileSync(path)).toHaveLength(0)
  })

  it.each([
    'DROP TABLE __drizzle_migrations',
    'DELETE FROM __drizzle_migrations',
    'UPDATE __drizzle_migrations SET created_at = 0',
    'DROP TABLE ports',
  ])('refuses a damaged database after %s', (statement) => {
    const path = join(dir, 'ports.db')
    const db = open(path)
    db.$client.exec(statement)
    db.$client.close()
    const before = readFileSync(path)
    expect(() => openDatabase(path, migrations, strict)).toThrow()
    expect(readFileSync(path)).toEqual(before)
  })

  it('does not apply pending migrations to a mounted file', () => {
    const path = join(dir, 'ports.db')
    open(path).$client.close()
    const later = { ...migrations[0]!, hash: 'later', sql: ['DROP TABLE ports'] }
    expect(() => openDatabase(path, [...migrations, later], strict)).toThrow(/prepared/)
    openDatabase(path, migrations, strict).$client.close()
  })
})

describe('a fresh database from a 0.6 backup', () => {
  const cutover = new Date('2026-12-19T13:00:00.123Z')
  const timestamp = cutover.toISOString()
  const time = cutover.getTime()
  let backup: string
  let destination: string

  beforeEach(() => {
    vi.spyOn(Date, 'now').mockReturnValue(time + 1000)
    backup = join(dir, 'old.db')
    destination = join(dir, 'ports.db')
    const old = new Database(backup)
    old.exec(`
      CREATE TABLE __drizzle_migrations (hash TEXT, created_at INTEGER);
      CREATE TABLE ports (id TEXT PRIMARY KEY, ticket TEXT, fees_earned INTEGER, dockings INTEGER, founded_at INTEGER);
      INSERT INTO ports VALUES ('mistholm', 'old-ticket', 80, 20, ${time - 500});
      CREATE TABLE retired_port_names (name TEXT PRIMARY KEY, retired_at INTEGER);
      INSERT INTO retired_port_names VALUES ('alderbay', ${time - 1000}), ('ashbay', ${time - RETIRED_NAME_REST_MS});
      CREATE TABLE captains (id TEXT, port TEXT);
      INSERT INTO captains VALUES ('old-captain', 'mistholm');
      CREATE TABLE storage (key TEXT, value TEXT);
      INSERT INTO storage VALUES ('market:saltwick:stock', 'old-stock');
    `)
    const insert = old.prepare('INSERT INTO __drizzle_migrations VALUES (?, ?)')
    for (const [at, hash] of legacyMigrations)
      insert.run(hash, at)
    old.close()
  })

  afterEach(() => vi.restoreAllMocks())

  it('refuses the old migration history before writing even the journal mode', () => {
    const before = readFileSync(backup)
    expect(() => open(backup)).toThrow(/NUXT_DATABASE_PATH/)
    expect(readFileSync(backup)).toEqual(before)
  })

  it('refuses old tables even if the migration journal is missing', () => {
    const db = new Database(backup)
    db.exec('DROP TABLE __drizzle_migrations')
    db.close()
    expect(() => open(backup)).toThrow(/Incompatible database/)
  })

  it('reserves active slugs from cutover and keeps only the unexpired remainder for retired names across restarts', () => {
    const before = readFileSync(backup)
    expect(prepareDatabase(backup, destination, timestamp)).toBe(2)
    expect(readFileSync(backup)).toEqual(before)
    for (let start = 0; start < 2; start++) {
      const db = openDatabase(destination, migrations, { requirePrepared: true })
      opened.push(db)
      for (const table of ['ports', 'captains', 'trades', 'scores', 'storage'])
        expect(db.all(sql`select * from ${sql.identifier(table)}`)).toEqual([])
      expect(listRetiredPortNames(db, cutover)).toEqual(['alderbay', 'mistholm'])
      const expiry = time + RETIRED_NAME_REST_MS
      expect(listRetiredPortNames(db, new Date(expiry - 1001))).toEqual(['alderbay', 'mistholm'])
      expect(listRetiredPortNames(db, new Date(expiry - 1000))).toEqual(['mistholm'])
      expect(listRetiredPortNames(db, new Date(expiry))).toEqual([])
      db.$client.close()
    }
  })

  it.each([
    'DROP TABLE __drizzle_migrations',
    'DELETE FROM __drizzle_migrations WHERE rowid = 4',
    'INSERT INTO __drizzle_migrations VALUES (\'extra\', 1)',
    'UPDATE __drizzle_migrations SET hash = \'wrong\' WHERE rowid = 7',
    'UPDATE __drizzle_migrations SET created_at = created_at + 1 WHERE rowid = 1',
    'UPDATE ports SET founded_at = NULL',
    'UPDATE ports SET founded_at = -1',
    'UPDATE retired_port_names SET retired_at = 0.5',
    `UPDATE retired_port_names SET retired_at = ${time + 1}`,
    'UPDATE ports SET id = \'bad-name\'',
  ])('rejects invalid source data before publishing after %s', (statement) => {
    new Database(backup).exec(statement).close()
    const before = readFileSync(backup)
    expect(() => prepareDatabase(backup, destination, timestamp)).toThrow()
    expect(readFileSync(backup)).toEqual(before)
    expect(existsSync(destination)).toBe(false)
  })

  it('checks active founding times independently of retirements', () => {
    new Database(backup).exec('DELETE FROM retired_port_names').close()
    expect(() => prepareDatabase(backup, destination, new Date(time - 501).toISOString())).toThrow(/cutover/)
    expect(existsSync(destination)).toBe(false)
    expect(prepareDatabase(backup, destination, new Date(time - 500).toISOString())).toBe(1)
  })

  it.each([
    '2026-12-19', '2026-12-19T13:00Z', '2026-12-19 13:00:00Z', '2026-12-19T13:00:00+00:00',
    '2026-12-19T13:00:00.1234Z', '2026-11-31T13:00:00Z', '2026-12-18T24:00:00Z', '2999-01-01T00:00:00Z',
  ])('rejects a malformed or future cutover %s even with no reservations', (invalid) => {
    new Database(backup).exec('DELETE FROM ports; DELETE FROM retired_port_names').close()
    expect(() => prepareDatabase(backup, destination, invalid)).toThrow(/cutover/)
    expect(existsSync(destination)).toBe(false)
  })

  it('accepts whole UTC seconds and an empty set, but refuses stale sidecars', () => {
    new Database(backup).exec('DELETE FROM ports; DELETE FROM retired_port_names').close()
    writeFileSync(destination + '-wal', '')
    expect(() => prepareDatabase(backup, destination, timestamp)).toThrow(/sidecars/)
    expect(existsSync(destination)).toBe(false)
    rmSync(destination + '-wal')
    expect(prepareDatabase(backup, destination, '2026-12-19T13:00:00Z')).toBe(0)
  })

  it('publishes no file if a name has two conflicting reservations', () => {
    const db = new Database(backup)
    db.prepare('INSERT INTO retired_port_names VALUES (?, ?)').run('mistholm', time - 1000)
    db.close()
    expect(() => prepareDatabase(backup, destination, timestamp)).toThrow()
    expect(existsSync(destination)).toBe(false)
  })

  it('refuses to overwrite a database or use the wrong source or cutover time', () => {
    const before = readFileSync(backup)
    expect(() => prepareDatabase(backup, backup, timestamp)).toThrow(/EEXIST/)
    expect(readFileSync(backup)).toEqual(before)
    expect(() => prepareDatabase(backup, destination, new Date(time - 5000).toISOString())).toThrow(/cutover/)
    expect(existsSync(destination)).toBe(false)
    open(destination).$client.close()
    expect(() => prepareDatabase(destination, join(dir, 'another.db'), timestamp)).toThrow()
  })
})

describe('captains', () => {
  const now = new Date('2026-12-13T23:59:00.000Z')

  it('signs a captain on with the day\'s coins and an empty hold, docked at the port', () => {
    const db = open(':memory:')
    const row = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now })
    expect(row.id).toMatch(/^[\da-f-]{36}$/)
    expect(toCaptain(row)).toEqual({
      name: 'Salty Gull',
      coins: 100,
      hold: {},
      holdSize: 20,
      port: 'saltwick',
      voyage: null,
      voyages: 0,
      voyagesPerDay: 12,
      day: '2026-12-13',
    })
    expect(findCaptain(db, row.id)).toEqual(row)
  })

  it('gives every captain an id of their own', () => {
    const db = open(':memory:')
    const ids = new Set(Array.from({ length: 50 }, () => createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now }).id))
    expect(ids.size).toBe(50)
  })

  it('keeps the hold as it was stored', () => {
    const db = open(':memory:')
    const row = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now })
    db.run(sql`update captains set hold = ${JSON.stringify({ salt: 4, tea: 2 })} where id = ${row.id}`)
    expect(findCaptain(db, row.id)?.hold).toEqual({ salt: 4, tea: 2 })
  })

  it('notes when a captain was last seen', () => {
    const db = open(':memory:')
    const row = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now })
    const later = new Date(now.getTime() + 60_000)
    touchCaptain(db, row.id, later)
    expect(findCaptain(db, row.id)?.lastSeenAt).toEqual(later)
  })

  it('removes a captain once', () => {
    const db = open(':memory:')
    const row = createCaptain(db, { name: 'Salty Gull', port: 'saltwick', now })
    expect(deleteCaptain(db, row.id)).toBe(true)
    expect(findCaptain(db, row.id)).toBeUndefined()
    expect(deleteCaptain(db, row.id)).toBe(false)
  })
})
