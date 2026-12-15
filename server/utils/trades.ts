import { count, desc, eq } from 'drizzle-orm'
import type { Hold } from '../../shared/types/captains'
import type { LedgerEntry, TradeSide } from '../../shared/types/market'
import { HOLD_SIZE } from '../../shared/utils/captains'
import type { GoodId } from '../../shared/utils/goods'
import type { SeaDatabase, SeaQueries } from '../database/open'
import type { CaptainRow, TradeRow } from '../database/schema'
import { captains, trades } from '../database/schema'
import { findCaptain, turnCaptainDay } from './captains'
import { nextScoredAt } from './scores'

/**
 * A port's ledger: the trades made in it, and no other port's. Every query
 * names the port it was made for, so a route that holds a port's ledger
 * cannot read or write another's. The `tenancy:resolved` hook makes one per
 * request, for the request's port (see `server/plugins/port-market.ts`).
 */
export interface PortLedger {
  readonly port: string
  /** The latest trades in this port, newest first. */
  recent: (limit?: number) => TradeRow[]
  /** How many trades were made in this port. */
  count: () => number
  /** Writes a trade made in this port, in the transaction that makes it. */
  record: (tx: SeaQueries, trade: Omit<typeof trades.$inferInsert, 'id' | 'port'>) => TradeRow
}

export function portLedger(db: SeaQueries, port: string): PortLedger {
  return {
    port,
    recent: (limit = 10) => db.select().from(trades)
      .where(eq(trades.port, port))
      .orderBy(desc(trades.createdAt), desc(trades.id))
      .limit(limit)
      .all(),
    count: () => db.select({ value: count() }).from(trades).where(eq(trades.port, port)).get()?.value ?? 0,
    record: (tx, trade) => tx.insert(trades).values({ ...trade, port }).returning().get(),
  }
}

export function toLedgerEntry(row: TradeRow): LedgerEntry {
  return {
    id: row.id,
    port: row.port,
    good: row.good,
    side: row.side,
    units: row.units,
    total: row.total,
    at: row.createdAt.toISOString(),
  }
}

/**
 * Why a captain cannot make a trade: the captain no longer exists, the ship
 * is not docked at this port, the captain is short of coins, the hold has no
 * room for the goods, or it holds fewer units than are to be sold.
 */
export type TradeRefusal = 'no-captain' | 'elsewhere' | 'at-sea' | 'coins' | 'hold' | 'aboard'

export type TradeResult
  = | { ok: true, row: CaptainRow, trade: TradeRow }
    | { ok: false, reason: TradeRefusal, row?: CaptainRow }

/**
 * Makes a trade at the price the market quoted, `total` coins for `units`
 * units: moves the coins and the goods, and writes the trade in the port's
 * ledger, in one transaction. The ship must be docked at the ledger's port.
 * The port's stock is the caller's to move, in `alongside`: it runs in the
 * same transaction once the trade is written, so a failure there undoes the
 * trade, and a crash keeps both or neither.
 */
export function makeTrade(
  db: SeaDatabase,
  ledger: PortLedger,
  options: {
    captain: string
    good: GoodId
    side: TradeSide
    units: number
    total: number
    now: Date
    /** Writes that land with the trade or not at all, such as the move of the port's stock. */
    alongside?: (tx: SeaQueries) => void
  },
): TradeResult {
  const { good, side, units, total, now } = options
  return db.transaction((tx) => {
    const found = findCaptain(tx, options.captain)
    if (!found)
      return { ok: false, reason: 'no-captain' }
    const row = turnCaptainDay(tx, found, now)
    if (row.port !== ledger.port)
      return { ok: false, reason: row.port === null ? 'at-sea' : 'elsewhere', row }

    const aboard = row.hold[good] ?? 0
    const unitsAboard = Object.values(row.hold).reduce((sum, count) => sum + (count ?? 0), 0)
    let coins = row.coins
    if (side === 'buy') {
      if (total > coins)
        return { ok: false, reason: 'coins', row }
      if (unitsAboard + units > HOLD_SIZE)
        return { ok: false, reason: 'hold', row }
      coins -= total
    }
    else {
      if (units > aboard)
        return { ok: false, reason: 'aboard', row }
      coins += total
    }

    // A good no longer carried is left out of the hold.
    const left = aboard + (side === 'buy' ? units : -units)
    const hold = Object.fromEntries(Object.entries({ ...row.hold, [good]: left }).filter(([, count]) => count)) as Hold
    const updated = tx.update(captains)
      .set({ coins, hold, scoredAt: nextScoredAt(row, coins, now), lastSeenAt: now })
      .where(eq(captains.id, row.id))
      .returning()
      .get()
    const trade = ledger.record(tx, { captainId: row.id, day: row.day, good, side, units, total, createdAt: now })
    options.alongside?.(tx)
    return { ok: true, row: updated, trade }
  })
}
