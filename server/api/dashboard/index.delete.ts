import type { ClosedPortResponse } from '../../../shared/types/harbour-office'

/**
 * Closes this port, for its harbour master only: removes it with its ledger
 * and storage, moves the ships docked here to the nearest seeded port and
 * turns back those bound here, keeps its name from ever being used again,
 * and drops its cached answer, so its host is uncharted waters from the next
 * request on. The harbour master's cookie goes with it.
 */
export default defineEventHandler(async (event): Promise<ClosedPortResponse> => {
  assertSameOrigin(event)
  const { id } = requireHarbourMaster(event)
  limitDashboardChanges(event, id)

  const removed = await retireFoundedPort(id, 'closed')
  if (!removed)
    throw createError({ status: 404, statusText: 'There is no such port' })
  endHarbourMasterSession(event)
  return { closed: id, moved: removed.moved, movedTo: removed.movedTo, turnedBack: removed.turnedBack }
})
