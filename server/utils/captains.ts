import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { Captain } from '../../shared/types/captains'
import type { CaptainRow } from '../database/schema'
import { captains } from '../database/schema'
import { HOLD_SIZE, STARTING_COINS, utcDay } from '../../shared/utils/captains'
import type { SeaDatabase } from '../database/open'

/** What a captain is shown of themselves: everything but the id, which stays in the cookie. */
export function toCaptain(row: CaptainRow): Captain {
  return { name: row.name, coins: row.coins, hold: row.hold, holdSize: HOLD_SIZE, port: row.port, day: row.day }
}

/** Signs a new captain on, docked at `port`, with the day's coins and an empty hold. */
export function createCaptain(db: SeaDatabase, options: { name: string, port: string, now: Date }): CaptainRow {
  return db.insert(captains).values({
    id: randomUUID(),
    name: options.name,
    coins: STARTING_COINS,
    hold: {},
    port: options.port,
    day: utcDay(options.now),
    createdAt: options.now,
    lastSeenAt: options.now,
  }).returning().get()
}

export function findCaptain(db: SeaDatabase, id: string): CaptainRow | undefined {
  return db.select().from(captains).where(eq(captains.id, id)).get()
}

export function touchCaptain(db: SeaDatabase, id: string, now: Date): void {
  db.update(captains).set({ lastSeenAt: now }).where(eq(captains.id, id)).run()
}

/** Removes a captain, and returns whether there was one. */
export function deleteCaptain(db: SeaDatabase, id: string): boolean {
  return db.delete(captains).where(eq(captains.id, id)).run().changes > 0
}

/**
 * The captain whose session cookie this port's host received, or `null`. A
 * cookie of a captain who no longer exists is removed.
 */
export function getSessionCaptain(event: H3Event): { row: CaptainRow, issuedAt: number } | null {
  const claims = readCaptainSession(event)
  if (!claims)
    return null
  const row = findCaptain(useDatabase(), claims.captain)
  if (!row) {
    clearCaptainSession(event)
    return null
  }
  return { row, issuedAt: claims.issuedAt }
}
