import type { DashboardResponse } from '../../../shared/types/harbour-office'
import { readPortSettings } from '../../../shared/utils/harbour-office'

/**
 * Changes the harbour fee and the flag of this port, for its harbour master
 * only. Each is a pick, as at the harbour office. The lookup resolver's
 * cached answer for the port is dropped with `invalidatePortLookup()`, so the
 * next request on its host resolves it with the new values, and the cached
 * chart and quays are dropped, so they are drawn with the new flag.
 */
export default defineEventHandler(async (event): Promise<DashboardResponse> => {
  assertSameOrigin(event)
  const { id } = requireHarbourMaster(event)
  // A validator's `null` would let the body through unchecked: `false` refuses it.
  const settings = await readValidatedBody(event, body => readPortSettings(body) ?? false)
  limitDashboardChanges(event, id)

  const db = useDatabase()
  const row = updatePortSettings(db, id, settings)
  if (!row)
    throw createError({ status: 404, statusText: 'There is no such port' })
  await invalidatePortLookup({ id })
  await dropCachedQuays()
  return toDashboard(db, row, seededSpots())
})
