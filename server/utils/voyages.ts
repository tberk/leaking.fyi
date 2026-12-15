import { randomUUID } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { SeaDatabase } from '../database/open'
import type { CaptainRow } from '../database/schema'
import { captains, ports } from '../database/schema'
import { VOYAGES_PER_DAY } from '../../shared/utils/captains'
import { findCaptain, turnCaptainDay } from './captains'
import { nextScoredAt } from './scores'

/**
 * Voyages between ports, as the database keeps them.
 *
 * A ship is docked at one port, or at sea between two: `port` is set, or
 * `departedFrom`, `boundFor` and `ticket` are. Each change happens in one
 * transaction that reads the row and writes it back, so two requests at once
 * cannot both set sail, and a ticket cannot dock twice: the ship is never in
 * two places.
 */

/**
 * Why a ship cannot set sail: the captain no longer exists, the ship lies at
 * another port, it is at sea on another voyage, or the day's voyages are used.
 */
export type SailRefusal = 'no-captain' | 'elsewhere' | 'at-sea' | 'no-voyages'

interface SailAllowed {
  ok: true
  row: CaptainRow
  /** The id of the ticket to issue, which the row now keeps. */
  ticket: string
  /** Whether this ticket replaces one of a voyage under way, which then counts no voyage. */
  reissued: boolean
}

export type SailResult = SailAllowed | { ok: false, reason: SailRefusal, row?: CaptainRow }

/**
 * Sets sail from `from` for `to`, and returns the id of the docking ticket to
 * issue. The voyage counts now, and the ship is at sea from now on, so the
 * port it left no longer has it.
 *
 * A ship already at sea from `from` to `to` gets a new ticket for the same
 * voyage, without counting another: the ticket before it may have expired, or
 * been lost with a closed tab. The new ticket replaces it.
 */
export function setSail(
  db: SeaDatabase,
  options: { captain: string, from: string, to: string, now: Date },
): SailResult {
  const { from, to, now } = options
  return db.transaction((tx) => {
    const found = findCaptain(tx, options.captain)
    if (!found)
      return { ok: false, reason: 'no-captain' }
    const row = turnCaptainDay(tx, found, now)
    const ticket = randomUUID()

    if (row.port === null) {
      if (row.departedFrom !== from || row.boundFor !== to)
        return { ok: false, reason: 'at-sea', row }
      const updated = tx.update(captains).set({ ticket, lastSeenAt: now }).where(eq(captains.id, row.id)).returning().get()
      return { ok: true, row: updated, ticket, reissued: true }
    }

    if (row.port !== from)
      return { ok: false, reason: 'elsewhere', row }
    if (row.voyages >= VOYAGES_PER_DAY)
      return { ok: false, reason: 'no-voyages', row }

    const updated = tx.update(captains)
      .set({ port: null, departedFrom: from, boundFor: to, ticket, voyages: row.voyages + 1, scoredAt: nextScoredAt(row, row.coins, now), lastSeenAt: now })
      .where(eq(captains.id, row.id))
      .returning()
      .get()
    return { ok: true, row: updated, ticket, reissued: false }
  })
}

/**
 * Why a ticket whose signature holds cannot dock: its captain no longer
 * exists, or it is not the ticket the captain's row keeps, as it was used, or
 * another replaced it.
 */
export type DockRefusal = 'no-captain' | 'used'

export type DockResult = { ok: true, row: CaptainRow, fee: number } | { ok: false, reason: DockRefusal }

/**
 * Docks a ship at `to` with the ticket `ticket`, issued in `from`, and charges
 * the harbour fee. The ticket must be the one the captain's row keeps, which
 * docking clears, so each ticket docks once.
 *
 * The port it left is kept as the one it last sailed from, where the ship
 * goes if `to` is removed while it lies there.
 *
 * A captain who cannot pay the whole fee pays what they have: a ship is never
 * kept at sea for want of coins. A founded port counts the fee it was paid
 * and the docking, in the same transaction, for its harbour master's
 * dashboard; the fee goes to no captain.
 */
export function dockShip(
  db: SeaDatabase,
  options: { captain: string, ticket: string, from: string, to: string, fee: number, now: Date },
): DockResult {
  const { ticket, from, to, now } = options
  return db.transaction((tx) => {
    const found = findCaptain(tx, options.captain)
    if (!found)
      return { ok: false, reason: 'no-captain' }
    const row = turnCaptainDay(tx, found, now)
    if (row.port !== null || row.ticket !== ticket || row.departedFrom !== from || row.boundFor !== to)
      return { ok: false, reason: 'used' }

    const fee = Math.min(Math.max(0, options.fee), row.coins)
    const coins = row.coins - fee
    const updated = tx.update(captains)
      .set({ port: to, departedFrom: null, boundFor: null, ticket: null, sailedFrom: from, coins, scoredAt: nextScoredAt(row, coins, now), lastSeenAt: now })
      .where(eq(captains.id, row.id))
      .returning()
      .get()
    // A seeded port has no row here, and counts nothing.
    tx.update(ports)
      .set({ feesEarned: sql`${ports.feesEarned} + ${fee}`, dockings: sql`${ports.dockings} + 1` })
      .where(eq(ports.id, to))
      .run()
    return { ok: true, row: updated, fee }
  })
}
