import { eq, sql } from 'drizzle-orm'
import { defineDriver } from 'unstorage'
import type { SeaDatabase } from './open'
import { storage } from './schema'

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
      options.database().insert(storage).values({ key: rowKey(key), value })
        .onConflictDoUpdate({ target: storage.key, set: { value } })
        .run()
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
