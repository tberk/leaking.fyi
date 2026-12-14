import type { CaptainsResponse } from '../../shared/types/scores'
import { utcDay, utcDayAfter } from '../../shared/utils/captains'

/**
 * The captains' table: today's standings and yesterday's final table, each
 * the top captains who sailed or traded that day, by generated name and coins
 * only. On the apex only, and never cached, as the standings move with every
 * trade.
 */
export default defineEventHandler((): CaptainsResponse => {
  const now = new Date()
  const db = useDatabase()
  return {
    today: captainsTable(db, utcDay(now)),
    yesterday: captainsTable(db, utcDayAfter(now, -1)),
  }
})
