import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { Hold } from '../../shared/types/captains'
import type { GoodId } from '../../shared/utils/goods'

/**
 * A captain: a random id and a name from the word lists, and nothing else of
 * the person behind it. The session cookie of each host holds the id, so a
 * lost cookie is a lost captain.
 */
export const captains = sqliteTable('captains', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  coins: integer('coins').notNull(),
  /** Units of each good in the hold. */
  hold: text('hold', { mode: 'json' }).$type<Hold>().notNull(),
  /** The port the ship is docked at, or `null` while it is at sea. */
  port: text('port'),
  /** While at sea: the port the ship left, where an expired ticket is issued again. */
  departedFrom: text('departed_from'),
  /** While at sea: the port the ship is bound for. */
  boundFor: text('bound_for'),
  /**
   * While at sea: the id of the one docking ticket that may still be used.
   * Docking clears it, so a ticket is used once; issuing another replaces it.
   */
  ticket: text('ticket'),
  /** How many voyages the captain has started on `day`. */
  voyages: integer('voyages').notNull().default(0),
  /** The UTC day, as `YYYY-MM-DD`, that the coins, the hold and the voyages belong to. */
  day: text('day').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  /** When the captain was last seen, for removing long-idle captains at rollover. */
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
}, table => [
  index('captains_last_seen_at_idx').on(table.lastSeenAt),
])

export type CaptainRow = typeof captains.$inferSelect

/**
 * The ledger: every trade made in a port, one row each. A port reads its own
 * rows only, through the ledger the `tenancy:resolved` hook scopes to it (see
 * `server/plugins/port-market.ts`).
 */
export const trades = sqliteTable('trades', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** The port the trade was made in. */
  port: text('port').notNull(),
  /** The captain who traded, until they leave the sea. */
  captainId: text('captain_id').references(() => captains.id, { onDelete: 'set null' }),
  /** The UTC day of the trade, as `YYYY-MM-DD`. */
  day: text('day').notNull(),
  good: text('good').$type<GoodId>().notNull(),
  side: text('side', { enum: ['buy', 'sell'] }).notNull(),
  units: integer('units').notNull(),
  /** Coins paid or received for all units. */
  total: integer('total').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
}, table => [
  index('trades_port_created_at_idx').on(table.port, table.createdAt),
  index('trades_captain_id_idx').on(table.captainId),
])

export type TradeRow = typeof trades.$inferSelect
