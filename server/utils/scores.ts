import { lt, sql } from 'drizzle-orm'
import type { CaptainsTable } from '../../shared/types/scores'
import { IDLE_DAYS, STARTING_COINS, TABLE_SIZE, utcDay, utcDayAfter } from '../../shared/utils/captains'
import type { SeaDatabase, SeaQueries } from '../database/open'
import type { CaptainRow } from '../database/schema'
import { captains, scores, trades } from '../database/schema'

/**
 * The day's score and the captains' table.
 *
 * A captain's score is the coins they end the day with. A captain is on the
 * day's table once they sail or trade, from when `scoredAt` is set; it moves
 * on every change of coins, so that of two captains with as many coins the one
 * who reached the amount first ranks higher. When a captain's day turns, the
 * score of the day before is kept in `scores`, which yesterday's table is read
 * from. Days turn for each captain when they are next seen, and for every
 * captain at once in the rollover.
 */

/**
 * The `scoredAt` of a captain who sails or trades now and ends with `coins`:
 * now, when the coins change; otherwise unchanged, or now if this is the
 * captain's first voyage or trade of the day.
 */
export function nextScoredAt(row: Pick<CaptainRow, 'coins' | 'scoredAt'>, coins: number, now: Date): Date {
  return coins !== row.coins ? now : row.scoredAt ?? now
}

/**
 * Keeps the score of a captain's day, if they sailed or traded that day, and
 * returns whether it was kept now. A day's score is kept once.
 */
export function keepScore(db: SeaQueries, row: CaptainRow): boolean {
  if (!row.scoredAt)
    return false
  return db.insert(scores)
    .values({ day: row.day, captainId: row.id, name: row.name, coins: row.coins, scoredAt: row.scoredAt })
    .onConflictDoNothing()
    .run()
    .changes > 0
}

/** What a captain's row is set to when a new day starts for them: the ship stays where it is. */
export function freshDay(day: string) {
  return { day, coins: STARTING_COINS, hold: {}, voyages: 0, scoredAt: null }
}

export interface Rollover {
  /** The day that started for every captain. */
  day: string
  /** Scores of earlier days kept for captains not seen since their day ended. */
  kept: number
  /** Captains whose day turned. */
  turned: number
  /** Captains removed after going unseen for `IDLE_DAYS` days. */
  removed: number
  /** Scores removed for being older than `IDLE_DAYS` days. */
  pruned: number
  /** Trades removed from the ports' ledgers for being older than `IDLE_DAYS` days. */
  prunedTrades: number
}

/**
 * Starts the day of `now` for every captain still on an earlier one, after
 * keeping the score of that day, and removes captains unseen for `IDLE_DAYS`
 * days, with their scores, and scores and trades as old. Captains seen since
 * midnight have kept their score already, when their day turned. Running it
 * again on the same day changes nothing but what has grown idle since.
 */
export function rollOver(db: SeaDatabase, now: Date): Rollover {
  const day = utcDay(now)
  const oldest = utcDayAfter(now, -IDLE_DAYS)
  return db.transaction((tx) => {
    const stale = tx.select().from(captains).where(lt(captains.day, day)).all()
    const kept = stale.filter(row => keepScore(tx, row)).length
    const turned = tx.update(captains).set(freshDay(day)).where(lt(captains.day, day)).run().changes
    const prunedTrades = tx.delete(trades).where(lt(trades.day, oldest)).run().changes
    const removed = tx.delete(captains).where(lt(captains.lastSeenAt, new Date(now.getTime() - IDLE_DAYS * 24 * 60 * 60 * 1000))).run().changes
    const pruned = tx.delete(scores).where(lt(scores.day, oldest)).run().changes
    return { day, kept, turned, removed, pruned, prunedTrades }
  })
}

/**
 * The captains' table of `day`: the top `TABLE_SIZE` captains who sailed or
 * traded that day, by coins, ties going to whoever reached the amount first.
 *
 * Read from the kept scores and from the captains still on that day, so the
 * table is whole before the rollover has run: a captain whose day has turned
 * is in `scores`, and one still on it is not, until it turns.
 */
export function captainsTable(db: SeaQueries, day: string): CaptainsTable {
  const scored = sql`
    select ${scores.captainId} as id, ${scores.name} as name, ${scores.coins} as coins, ${scores.scoredAt} as scored_at
    from ${scores} where ${scores.day} = ${day}
    union all
    select ${captains.id}, ${captains.name}, ${captains.coins}, ${captains.scoredAt}
    from ${captains} where ${captains.day} = ${day} and ${captains.scoredAt} is not null`
  const rows = db.all<{ name: string, coins: number, scored_at: number }>(sql`
    select name, coins, scored_at from (${scored})
    order by coins desc, scored_at asc, id asc
    limit ${TABLE_SIZE}`)
  const [count] = db.all<{ count: number }>(sql`select count(*) as count from (${scored})`)
  return {
    day,
    entries: rows.map((row, index) => ({
      rank: index + 1,
      name: row.name,
      coins: row.coins,
      at: new Date(row.scored_at).toISOString(),
    })),
    captains: count?.count ?? 0,
  }
}
