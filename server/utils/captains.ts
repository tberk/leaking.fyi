import { AsyncLocalStorage } from 'node:async_hooks'
import { randomUUID } from 'node:crypto'
import { and, eq, like } from 'drizzle-orm'
import type { H3Event } from 'h3'
import type { Captain } from '../../shared/types/captains'
import type { CaptainRow } from '../database/schema'
import { captains } from '../database/schema'
import { HOLD_SIZE, STARTING_COINS, utcDay, VOYAGES_PER_DAY } from '../../shared/utils/captains'
import type { SeaDatabase, SeaQueries } from '../database/open'
import { freshDay, keepScore } from './scores'

/**
 * What a captain is shown of themselves: everything but the id, which stays
 * in the cookie, and the ticket, which only the port they left hands out.
 */
export function toCaptain(row: CaptainRow): Captain {
  return {
    name: row.name,
    coins: row.coins,
    hold: row.hold,
    holdSize: HOLD_SIZE,
    port: row.port,
    voyage: row.port === null && row.departedFrom && row.boundFor ? { from: row.departedFrom, to: row.boundFor } : null,
    voyages: row.voyages,
    voyagesPerDay: VOYAGES_PER_DAY,
    day: row.day,
  }
}

// Only the in-process probe can mark a sign-on. Keep the distinction on the
// row from insertion, even if the request never gets its cookie back.
export const probeSignOn = new AsyncLocalStorage<true>()
const PROBE_PREFIX = 'probe-'

export function deleteProbeCaptains(db: SeaQueries, port: string): void {
  db.delete(captains).where(and(eq(captains.port, port), like(captains.id, `${PROBE_PREFIX}%`))).run()
}

/** Signs a new captain on, docked at `port`, with the day's coins and an empty hold. */
export function createCaptain(db: SeaDatabase, options: { name: string, port: string, now: Date }): CaptainRow {
  return db.insert(captains).values({
    id: probeSignOn.getStore() ? PROBE_PREFIX + randomUUID() : randomUUID(),
    name: options.name,
    coins: STARTING_COINS,
    hold: {},
    port: options.port,
    voyages: 0,
    day: utcDay(options.now),
    createdAt: options.now,
    lastSeenAt: options.now,
  }).returning().get()
}

export function findCaptain(db: SeaQueries, id: string): CaptainRow | undefined {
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
 * Starts a new day for a captain whose coins, hold and voyages belong to an
 * earlier one: keeps the score of that day, then gives the day's coins, an
 * empty hold and every voyage again. The ship stays where it is, at sea
 * included. Days turn at midnight UTC: for a captain when next seen, and for
 * every captain in the rollover task, whichever comes first.
 */
export function turnCaptainDay(db: SeaQueries, row: CaptainRow, now: Date): CaptainRow {
  const day = utcDay(now)
  if (row.day === day)
    return row
  return db.transaction((tx) => {
    keepScore(tx, row)
    return tx.update(captains)
      .set(freshDay(day))
      .where(eq(captains.id, row.id))
      .returning()
      .get()
  })
}

/**
 * The captain whose session cookie this port's host received, on today's
 * day, or `null`. A cookie of a captain who no longer exists is removed.
 */
export function getSessionCaptain(event: H3Event, now: Date = new Date()): { row: CaptainRow, issuedAt: number } | null {
  const claims = readCaptainSession(event)
  if (!claims)
    return null
  const db = useDatabase()
  const row = findCaptain(db, claims.captain)
  if (!row) {
    clearCaptainSession(event)
    return null
  }
  return { row: turnCaptainDay(db, row, now), issuedAt: claims.issuedAt }
}
