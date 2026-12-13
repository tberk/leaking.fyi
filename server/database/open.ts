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
 * The same steps as Drizzle's `migrate()`, which reads the migrations from a
 * folder. The server carries them in its bundle instead (see `nuxt.config.ts`),
 * read with Drizzle's `readMigrationFiles()` when it is built, so the server
 * needs no folder next to it.
 */
export function applyMigrations(db: SeaDatabase, migrations: MigrationMeta[]): number {
  db.run(sql`CREATE TABLE IF NOT EXISTS ${sql.identifier(MIGRATIONS_TABLE)} (
    id SERIAL PRIMARY KEY,
    hash text NOT NULL,
    created_at numeric
  )`)
  const [last] = db.values<[number, string, number]>(
    sql`SELECT id, hash, created_at FROM ${sql.identifier(MIGRATIONS_TABLE)} ORDER BY created_at DESC LIMIT 1`,
  )
  const pending = migrations.filter(migration => !last || Number(last[2]) < migration.folderMillis)

  db.transaction((tx) => {
    for (const migration of pending) {
      for (const statement of migration.sql) {
        if (statement.trim())
          tx.run(sql.raw(statement))
      }
      tx.run(sql`INSERT INTO ${sql.identifier(MIGRATIONS_TABLE)} ("hash", "created_at") VALUES (${migration.hash}, ${migration.folderMillis})`)
    }
  })
  return pending.length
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
    // WAL lets the leak report and the captains read while a write is under way.
    sqlite.pragma('journal_mode = WAL')
    sqlite.pragma('synchronous = NORMAL')
    sqlite.pragma('foreign_keys = ON')
    sqlite.pragma('busy_timeout = 5000')
    const db = drizzle(sqlite, { schema })
    applyMigrations(db, migrations)
    return db
  }
  catch (error) {
    sqlite.close()
    throw error
  }
}
