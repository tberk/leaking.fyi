import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core'
import type { Hold } from '../../shared/types/captains'
import type { GoodId } from '../../shared/utils/goods'
import type { PortLanguage } from '../../shared/utils/languages'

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
   * The port the ship last sailed from, set when it docks. The captain holds
   * that host's cookie, so a ship moved off a port that is removed is moved
   * there, where its captain can reach it.
   */
  sailedFrom: text('sailed_from'),
  /**
   * While at sea: the id of the one docking ticket that may still be used.
   * Docking clears it, so a ticket is used once; issuing another replaces it.
   */
  ticket: text('ticket'),
  /** How many voyages the captain has started on `day`. */
  voyages: integer('voyages').notNull().default(0),
  /** The UTC day, as `YYYY-MM-DD`, that the coins, the hold and the voyages belong to. */
  day: text('day').notNull(),
  /**
   * When the coins became what they are on `day`: set by the captain's first
   * voyage or trade of the day, and again whenever the coins change. `null`
   * while the captain has neither sailed nor traded on `day`, which keeps them
   * off the captains' table. Of two captains with as many coins, the one who
   * reached the amount first ranks higher.
   */
  scoredAt: integer('scored_at', { mode: 'timestamp_ms' }),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  /** When the captain was last seen, for removing long-idle captains at rollover. */
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
}, table => [
  index('captains_last_seen_at_idx').on(table.lastSeenAt),
  index('captains_day_coins_idx').on(table.day, table.coins),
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

/**
 * The day's scores, kept when a captain's day turns: the coins a captain who
 * sailed or traded that day ended it with. Yesterday's captains' table is read
 * from here. A score goes with its captain when they leave the sea.
 */
export const scores = sqliteTable('scores', {
  /** The UTC day of the score, as `YYYY-MM-DD`. */
  day: text('day').notNull(),
  captainId: text('captain_id').notNull().references(() => captains.id, { onDelete: 'cascade' }),
  /** The captain's generated name, as the table shows it. */
  name: text('name').notNull(),
  /** The coins at the end of the day: the day's score. */
  coins: integer('coins').notNull(),
  /** When the captain reached those coins, which settles a tie. */
  scoredAt: integer('scored_at', { mode: 'timestamp_ms' }).notNull(),
}, table => [
  primaryKey({ columns: [table.day, table.captainId] }),
  index('scores_day_coins_idx').on(table.day, table.coins),
  index('scores_captain_id_idx').on(table.captainId),
])

export type ScoreRow = typeof scores.$inferSelect

/**
 * What the ports keep in their tenant storage, such as the day's stock and
 * the tavern's rumour: one row per storage key. Nitro's `market` and `tavern`
 * storage are mounted on this table (see `server/plugins/port-storage.ts`),
 * so they are kept in the database on the volume and outlast a restart. Keys
 * are Nitro's, with the mount first, such as `market:saltwick:stock:2026-12-14`.
 */
export const storage = sqliteTable('storage', {
  key: text('key').primaryKey(),
  /** The value as Nitro's storage serialises it. */
  value: text('value').notNull(),
})

/**
 * The ports founded at the harbour office. Seeded ports are in config; these
 * are found by the lookup resolver (`server/tenancy.ts`), which reads a row by
 * its id, the first label of the port's host. A founded port's goods, fee and
 * canary are server-only, as a seeded port's are.
 */
export const ports = sqliteTable('ports', {
  /** The name from the word lists, such as `mistholm`: the tenant id and the first label of the host. */
  id: text('id').primaryKey(),
  /** The flag colour, as a hex colour such as `#0e7490`. */
  flag: text('flag').notNull(),
  /** The anchorage on the sea chart. */
  chartX: integer('chart_x').notNull(),
  chartY: integer('chart_y').notNull(),
  produces: text('produces', { mode: 'json' }).$type<GoodId[]>().notNull(),
  wants: text('wants', { mode: 'json' }).$type<GoodId[]>().notNull(),
  /** Coins a ship pays to dock. */
  harbourFee: integer('harbour_fee').notNull(),
  /** The language the port speaks, as a code such as `de`. */
  language: text('language').$type<PortLanguage>().notNull(),
  /** The value the leak report searches every response for, as for a seeded port. */
  canary: text('canary').notNull(),
  /**
   * The id of the founding ticket that may still make its bearer the harbour
   * master. Taking office clears it, so the port has one harbour master.
   */
  ticket: text('ticket'),
  foundedAt: integer('founded_at', { mode: 'timestamp_ms' }).notNull(),
  /** The harbour fees ships have paid to dock here, in coins. They go to no captain. */
  feesEarned: integer('fees_earned').notNull().default(0),
  /** How many ships have docked here. */
  dockings: integer('dockings').notNull().default(0),
}, table => [
  uniqueIndex('ports_chart_idx').on(table.chartX, table.chartY),
])

export type PortRow = typeof ports.$inferSelect

/**
 * The names of founded ports that are gone, closed by their harbour master or
 * abandoned. A name rests for `RETIRED_NAME_REST_MS` (30 days) before a port
 * of that name is founded again: by then every cookie and ticket of the old
 * port has expired, so none can be taken for one of the new port. The
 * abandonment task forgets names that have rested.
 */
export const retiredPortNames = sqliteTable('retired_port_names', {
  /** The port's name, as it was its id. */
  name: text('name').primaryKey(),
  /** Why the port is gone. */
  reason: text('reason', { enum: ['closed', 'abandoned'] }).notNull(),
  retiredAt: integer('retired_at', { mode: 'timestamp_ms' }).notNull(),
})

export type RetiredPortNameRow = typeof retiredPortNames.$inferSelect
