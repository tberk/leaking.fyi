import type { DashboardResponse } from '../../../shared/types/harbour-office'

/**
 * The harbour master's dashboard of this port: its settings, the fees it has
 * earned and its ledger. For the harbour master of this port only, on its
 * own host; never cached.
 */
export default defineEventHandler((event): DashboardResponse => {
  const row = requireHarbourMaster(event)
  return toDashboard(useDatabase(), row, seededSpots())
})
