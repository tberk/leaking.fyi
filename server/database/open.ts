import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import Database from 'better-sqlite3'
import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import * as schema from './schema'

export type SeaDatabase = BetterSQLite3Database<typeof schema> & { $client: Database.Database }

/** A transaction of the sea's database, as `db.transaction()` hands it to its callback. */
export type SeaTransaction = Parameters<Parameters<SeaDatabase['transaction']>[0]>[0]

/** The database, or a transaction of it: what queries run on. */
export type SeaQueries = SeaDatabase | SeaTransaction

/** Drizzle's own table of applied migrations, so `drizzle-kit migrate` agrees with the server. */
const MIGRATIONS_TABLE = '__drizzle_migrations'

/**
 * Applies the migrations that have not run yet, in one transaction, and
 * returns how many ran.
 *
 * The server bundles Drizzle's `readMigrationFiles()` output at build time
 * (see `nuxt.config.ts`). An existing journal must match that history up to
 * the last applied migration.
 */
export function applyMigrations(db: SeaDatabase, migrations: MigrationMeta[]): number {
  return db.transaction((tx) => {
    // Drizzle normally compares only timestamps. The old database has its
    // own migration history and must remain usable by the rollback image.
    const tables = tx.all<{ name: string }>(sql`SELECT name FROM sqlite_schema WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`)
    const history = tables.some(table => table.name === MIGRATIONS_TABLE)
      ? tx.all<{ hash: string, created_at: number }>(sql`SELECT hash, created_at FROM ${sql.identifier(MIGRATIONS_TABLE)} ORDER BY created_at`)
      : []
    const compatible = history.every((row, i) => {
      const expected = migrations[i]
      return expected && row.hash === expected.hash && row.created_at === expected.folderMillis
    })
    if (!compatible || (tables.length > 0 && history.length === 0))
      throw new Error('[leaking.fyi] Incompatible database. Set NUXT_DATABASE_PATH to a fresh file. Keep the 0.6 database for rollback.')

    tx.run(sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(MIGRATIONS_TABLE)} (
      id SERIAL PRIMARY KEY,
      hash text NOT NULL,
      created_at numeric
    )`)
    const pending = migrations.slice(history.length)
    for (const migration of pending) {
      for (const statement of migration.sql) {
        if (statement.trim())
          tx.run(sql.raw(statement))
      }
      tx.run(sql`INSERT INTO ${sql.identifier(MIGRATIONS_TABLE)} ("hash", "created_at") VALUES (${migration.hash}, ${migration.folderMillis})`)
    }
    return pending.length
  })
}

/**
 * Opens the SQLite database at `path`, creating the file and its directory
 * when they do not exist, and applies the migrations that have not run yet.
 * `:memory:` opens a database that lives as long as the process.
 */
export function openDatabase(path: string, migrations: MigrationMeta[]): SeaDatabase {
  if (path !== ':memory:')
    mkdirSync(dirname(path), { recursive: true })

  const sqlite = new Database(path)
  try {
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('busy_timeout = 5000')
    const db = drizzle(sqlite, { schema })
    applyMigrations(db, migrations)
    // Only change the persistent journal mode after accepting the database.
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('synchronous = NORMAL')
    return db
  }
  catch (error) {
    sqlite.close()
    throw error
  }
}
