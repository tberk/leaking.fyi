import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { sql } from 'drizzle-orm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

describe('a fresh database from a 0.6 backup', () => {
  const cutover = new Date('2026-12-19T13:00:00.000Z')
  const time = cutover.getTime()
  let backup: string
  let destination: string

  beforeEach(() => {
    backup = join(dir, 'old.db')
    destination = join(dir, 'ports.db')
    const old = new Database(backup)
    old.exec(`
      CREATE TABLE __drizzle_migrations (hash TEXT, created_at INTEGER);
      INSERT INTO __drizzle_migrations VALUES ('old', 1);
      CREATE TABLE ports (id TEXT PRIMARY KEY, ticket TEXT, fees_earned INTEGER, dockings INTEGER);
      INSERT INTO ports VALUES ('mistholm', 'old-ticket', 80, 20);
      CREATE TABLE retired_port_names (name TEXT PRIMARY KEY, retired_at INTEGER);
      INSERT INTO retired_port_names VALUES ('alderbay', ${time - 1000}), ('ashbay', ${time - RETIRED_NAME_REST_MS});
      CREATE TABLE captains (id TEXT, port TEXT);
      INSERT INTO captains VALUES ('old-captain', 'mistholm');
      CREATE TABLE storage (key TEXT, value TEXT);
      INSERT INTO storage VALUES ('market:saltwick:stock', 'old-stock');
    `)
    old.close()
  })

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
    expect(prepareDatabase(backup, destination, cutover)).toBe(2)
    expect(readFileSync(backup)).toEqual(before)
    for (let start = 0; start < 2; start++) {
      const db = open(destination)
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

  it('publishes no file if a name has two conflicting reservations', () => {
    const db = new Database(backup)
    db.prepare('INSERT INTO retired_port_names VALUES (?, ?)').run('mistholm', time - 1000)
    db.close()
    expect(() => prepareDatabase(backup, destination, cutover)).toThrow()
    expect(existsSync(destination)).toBe(false)
  })

  it('refuses to overwrite a database or use the wrong source or cutover time', () => {
    const before = readFileSync(backup)
    expect(() => prepareDatabase(backup, backup, cutover)).toThrow(/EEXIST/)
    expect(readFileSync(backup)).toEqual(before)
    expect(() => prepareDatabase(backup, destination, new Date(time - 5000))).toThrow(/cutover/)
    expect(existsSync(destination)).toBe(false)
    open(destination).$client.close()
    expect(() => prepareDatabase(destination, join(dir, 'another.db'), cutover)).toThrow()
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
