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
