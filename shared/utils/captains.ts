import type { Captain, Hold } from '../types/captains'

/** The coins every captain starts the day with. */
export const STARTING_COINS = 100

/** How many units of goods a ship's hold takes. */
export const HOLD_SIZE = 20

/** How many voyages a captain may start in a day. */
export const VOYAGES_PER_DAY = 12

/** The UTC day of a moment, as `YYYY-MM-DD`: days turn at midnight UTC. */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10)
}

/** How many captains the captains' table lists. */
export const TABLE_SIZE = 20

/** How long a captain may go unseen, and scores and trades are kept, before the rollover removes them, in days. */
export const IDLE_DAYS = 30

const DAY_MS = 24 * 60 * 60 * 1000

/** The UTC day `days` days after the day of `date` (before it, when negative). */
export function utcDayAfter(date: Date, days: number): string {
  return utcDay(new Date(date.getTime() + days * DAY_MS))
}

export function unitsAboard(hold: Hold): number {
  return Object.values(hold).reduce((sum, units) => sum + (units ?? 0), 0)
}

export function voyagesLeft(captain: Pick<Captain, 'voyagesPerDay' | 'voyages'>): number {
  return Math.max(0, captain.voyagesPerDay - captain.voyages)
}
