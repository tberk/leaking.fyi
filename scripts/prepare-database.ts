import { existsSync, linkSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { openDatabase } from '../server/database/open'
import { retiredPortNames } from '../server/database/schema'
import { RETIRED_NAME_REST_MS } from '../shared/utils/harbour-office'
import { isPortName } from '../shared/utils/port-names'
import { legacyMigrations } from './legacy-migrations'

function cutoverTime(timestamp: string): number {
  const time = Date.parse(timestamp)
  // Reject offsets, abbreviated dates and calendar overflow normalized by Date.parse.
  const iso = Number.isFinite(time) ? new Date(time).toISOString() : ''
  if (!/^\d{4}-/.test(timestamp) || (timestamp !== iso && timestamp !== iso.replace('.000Z', 'Z')) || time > Date.now())
    throw new Error('Invalid cutover time. Supply a past UTC instant with seconds or milliseconds and Z.')
  return time
}

function reservationsFrom(source: Database.Database, cutover: number) {
  const history = source.prepare<[], { created_at: number, hash: string }>(
    'SELECT created_at, hash FROM __drizzle_migrations ORDER BY created_at',
  ).all()
  if (history.length !== legacyMigrations.length || legacyMigrations.some(([time, hash], i) =>
    history[i]!.created_at !== time || history[i]!.hash !== hash))
    throw new Error('Expected the complete 0.6 migration history.')

  const rows = source.prepare<[], { slug: string, active: number, at: number }>(`
    SELECT id AS slug, 1 AS active, founded_at AS at FROM ports
    UNION ALL
    SELECT name, 0, retired_at FROM retired_port_names
  `).all()

  return rows.flatMap(({ slug, active, at }) => {
    if (!isPortName(slug) || !Number.isSafeInteger(at) || at < 0 || at > cutover)
      throw new Error('Invalid 0.6 reservation or cutover time.')
    const expiresAt = new Date((active ? cutover : at) + RETIRED_NAME_REST_MS)
    return expiresAt.getTime() > cutover ? [{ slug, expiresAt, reason: 'reset' as const }] : []
  })
}

/** Publish a complete, closed SQLite file without overwriting an existing destination. */
export function prepareDatabase(backup: string, destination: string, timestamp: string): number {
  const cutover = cutoverTime(timestamp)
  if (['-wal', '-shm', '-journal'].some(suffix => existsSync(destination + suffix)))
    throw new Error('Destination has stale SQLite sidecars.')
  const source = new Database(backup, { readonly: true })
  let reservations
  try {
    reservations = source.transaction(() => reservationsFrom(source, cutover))()
  }
  finally {
    source.close()
  }
  const migrations = readMigrationFiles({
    migrationsFolder: fileURLToPath(new URL('../server/database/migrations', import.meta.url)),
  })
  const parent = dirname(destination)
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, '.prepare-'))
  try {
    const path = join(dir, 'ports.db')
    const db = openDatabase(path, migrations)
    try {
      if (reservations.length)
        db.insert(retiredPortNames).values(reservations).run()
    }
    finally {
      db.$client.close()
    }
    linkSync(path, destination)
    return reservations.length
  }
  finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

if (import.meta.main) {
  const [backup, destination, timestamp] = process.argv.slice(2)
  if (!backup || !destination || !timestamp || process.argv.length !== 5)
    throw new Error('Usage: pnpm db:prepare <0.6-backup> <new-database> <cutover-UTC-ISO>')
  const count = prepareDatabase(backup, destination, timestamp)
  console.log(`Prepared a fresh database with ${count} reserved port names.`)
}
