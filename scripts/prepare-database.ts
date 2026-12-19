import { linkSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import Database from 'better-sqlite3'
import { readMigrationFiles } from 'drizzle-orm/migrator'
import { openDatabase } from '../server/database/open'
import { retiredPortNames } from '../server/database/schema'
import { RETIRED_NAME_REST_MS } from '../shared/utils/harbour-office'
import { isPortName } from '../shared/utils/port-names'

/** One read snapshot. The only 0.6 fields we need are two labels and a timestamp. */
function reservationsFrom(backup: string, cutover: Date) {
  const source = new Database(backup, { readonly: true })
  try {
    const rows = source.prepare<[number], { slug: string, retiredAt: number }>(`
      SELECT id AS slug, ? AS retiredAt FROM ports
      UNION ALL
      SELECT name, retired_at FROM retired_port_names
    `).all(cutover.getTime())

    return rows.flatMap(({ slug, retiredAt }) => {
      const expiresAt = new Date(retiredAt + RETIRED_NAME_REST_MS)
      if (!isPortName(slug) || !Number.isSafeInteger(retiredAt) || !Number.isFinite(expiresAt.getTime()) || retiredAt > cutover.getTime())
        throw new Error('Invalid 0.6 reservation or cutover time.')
      return expiresAt > cutover ? [{ slug, expiresAt, reason: 'reset' as const }] : []
    })
  }
  finally {
    source.close()
  }
}

/** Publish a complete, closed SQLite file without overwriting an existing destination. */
export function prepareDatabase(backup: string, destination: string, cutover: Date): number {
  if (!Number.isFinite(cutover.getTime()))
    throw new Error('Invalid cutover time.')
  const reservations = reservationsFrom(backup, cutover)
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
  if (!backup || !destination || !timestamp?.endsWith('Z') || process.argv.length !== 5)
    throw new Error('Usage: pnpm db:prepare <0.6-backup> <new-database> <cutover-UTC-ISO>')
  const count = prepareDatabase(backup, destination, new Date(timestamp))
  console.log(`Prepared a fresh database with ${count} reserved port names.`)
}
