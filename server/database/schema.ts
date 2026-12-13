import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core'
import type { Hold } from '../../shared/types/captains'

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
  /** The port the ship is docked at. */
  port: text('port'),
  /** The UTC day, as `YYYY-MM-DD`, that the coins and the hold belong to. */
  day: text('day').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  /** When the captain was last seen, for removing long-idle captains at rollover. */
  lastSeenAt: integer('last_seen_at', { mode: 'timestamp_ms' }).notNull(),
}, table => [
  index('captains_last_seen_at_idx').on(table.lastSeenAt),
])

export type CaptainRow = typeof captains.$inferSelect
