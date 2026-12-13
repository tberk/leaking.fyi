import migrations from '#migrations'
import type { SeaDatabase } from '../database/open'
import { openDatabase } from '../database/open'

export type { SeaDatabase }

let database: SeaDatabase | undefined

/**
 * The database of the sea, opened and migrated on first use. The server opens
 * it when it starts (see `server/plugins/database.ts`), so a migration that
 * fails shows at once, and the health check with it.
 */
export function useDatabase(): SeaDatabase {
  database ??= openDatabase(useRuntimeConfig().database.path, migrations)
  return database
}

/** Closes the database, which checkpoints the WAL into the file. */
export function closeDatabase(): void {
  database?.$client.close()
  database = undefined
}
