import type { ClosedPortResponse } from '../../../shared/types/harbour-office'

/**
 * Closes this port, for its harbour master only: removes it with its ledger
 * and storage, moves the ships docked here to the ports they last sailed
 * from and turns back those bound here, rests its name for 30 days,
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
  const names = new Map(listPorts().map(port => [port.id, port.public.name]))
  const movedTo = removed.movedTo.map(entry => ({ ...entry, name: names.get(entry.port) ?? '—' }))
  return { closed: id, moved: removed.moved, movedTo, turnedBack: removed.turnedBack }
})
