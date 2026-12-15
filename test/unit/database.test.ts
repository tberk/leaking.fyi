import { existsSync, mkdtempSync, rmSync } from 'node:fs'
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

  it('applies nothing of a migration that fails, and closes the file', () => {
    const broken: MigrationMeta = { sql: ['CREATE TABLE `fine` (`id` integer)', 'NOT SQL'], bps: true, folderMillis: Date.now(), hash: 'broken' }
    const path = join(dir, 'leaking.db')
    expect(() => openDatabase(path, [...migrations, broken])).toThrow()
    const db = open(path, [])
    const tables = db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table'`)
    expect(tables.map(table => table.name)).toEqual(['__drizzle_migrations'])
  })

  it('upgrades a database of the first migration, keeping its captains', () => {
    const path = join(dir, 'leaking.db')
    const first = open(path, migrations.slice(0, 1))
    first.run(sql`insert into captains (id, name, coins, hold, port, day, created_at, last_seen_at)
      values ('a1', 'Salty Gull', 100, '{}', 'saltwick', '2026-12-13', 1, 1)`)
    first.$client.close()

    const db = open(path)
    expect(db.all(sql`select hash from __drizzle_migrations`)).toHaveLength(migrations.length)
    const row = findCaptain(db, 'a1')!
    expect(row).toMatchObject({ name: 'Salty Gull', port: 'saltwick', voyages: 0, departedFrom: null, boundFor: null, ticket: null, scoredAt: null })
    expect(toCaptain(row)).toMatchObject({ port: 'saltwick', voyage: null, voyages: 0 })
  })

  it('opens a database in memory', () => {
    const db = open(':memory:')
    expect(db.all(sql`select id from captains`)).toEqual([])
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
