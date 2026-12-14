import { eq, sql } from 'drizzle-orm'
import { defineDriver } from 'unstorage'
import type { SeaDatabase, SeaQueries } from './open'
import { storage } from './schema'

/**
 * Writes the row of a storage key, the key with its mount first, as one
 * statement. The driver writes every item with it; a trade writes the port's
 * stock with it inside the transaction that writes the trade, so both land
 * or neither does. `value` is as Nitro's storage serialises it: JSON for an
 * object. A tenant's key comes from the module's `tenantStorageKey()`, which
 * is the key of the row for a base mounted with `databaseDriver`.
 */
export function writeStorageRow(db: SeaQueries, key: string, value: string): void {
  db.insert(storage).values({ key, value })
    .onConflictDoUpdate({ target: storage.key, set: { value } })
    .run()
}

export interface DatabaseDriverOptions {
  /** The mount's name, written before each key, so mounts never share a row. */
  base: string
  /** The database, asked for on each call, so it is opened only when first used. */
  database: () => SeaDatabase
}

/**
 * A Nitro storage driver that keeps each key in a row of the `storage` table.
 *
 * Every write is one SQLite statement, so it is atomic and durable: a reader
 * never sees half a value, and a crash leaves the value before or after the
 * write. better-sqlite3 runs each statement to the end before any other code
 * runs, so writes from two requests never interleave. A read, a change and a
 * write back are three steps, though: work that changes a value from what it
 * read, such as a trade on the stock, still runs alone (see `withStockLock`).
 * A write that must land together with rows of other tables goes through
 * `writeStorageRow` in their transaction, as a trade's move of the stock does.
 */
export const databaseDriver = defineDriver((options: DatabaseDriverOptions) => {
  const prefix = `${options.base}:`
  const rowKey = (key: string) => prefix + key
  const startsWith = (start: string) => sql`substr(${storage.key}, 1, ${start.length}) = ${start}`

  return {
    name: 'leaking-fyi-database',
    options,
    hasItem(key) {
      return options.database().select({ key: storage.key }).from(storage).where(eq(storage.key, rowKey(key))).get() !== undefined
    },
    getItem(key) {
      return options.database().select({ value: storage.value }).from(storage).where(eq(storage.key, rowKey(key))).get()?.value ?? null
    },
    setItem(key, value) {
      writeStorageRow(options.database(), rowKey(key), value)
    },
    removeItem(key) {
      options.database().delete(storage).where(eq(storage.key, rowKey(key))).run()
    },
    // `base` is relative to the mount, and missing for the whole mount.
    getKeys(base) {
      return options.database().select({ key: storage.key }).from(storage).where(startsWith(rowKey(base ?? '')))
        .all()
        .map(row => row.key.slice(prefix.length))
    },
    clear(base) {
      options.database().delete(storage).where(startsWith(rowKey(base ?? ''))).run()
    },
  }
})
