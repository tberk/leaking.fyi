import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sql } from 'drizzle-orm'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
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

  it.each([
    'DROP TABLE __drizzle_migrations',
    'DELETE FROM __drizzle_migrations',
    'UPDATE __drizzle_migrations SET created_at = 0',
    `UPDATE __drizzle_migrations SET hash = 'wrong'`,
  ])('leaves the file untouched in both startup modes after %s', (statement) => {
    const path = join(dir, 'ports.db')
    const db = open(path)
    db.$client.exec(statement)
    // Switching back to WAL before validating the journal would change the file.
    db.$client.pragma('journal_mode = DELETE')
    db.$client.close()
    const before = readFileSync(path)
    for (const requirePrepared of [false, true]) {
      expect(() => openDatabase(path, migrations, { requirePrepared })).toThrow(/Incompatible database.*NUXT_DATABASE_PATH/)
      expect(readFileSync(path)).toEqual(before)
    }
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

  it('refuses a missing application table even with a complete migration history', () => {
    const path = join(dir, 'ports.db')
    const db = open(path)
    db.$client.exec('DROP TABLE ports')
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
