import type { RetiredPortNameRow } from '../database/schema'
import type { RemovedPort } from './founded-ports'
import { removeFoundedPort, toFoundedTenant } from './founded-ports'

/**
 * Removing a founded port from the sea, as its harbour master closing it
 * does: the database's part in one transaction (see `removeFoundedPort`),
 * then its tenant storage, the lookup resolver's cached answer for it, and
 * the cached pages that drew it. Its host is uncharted waters from the next
 * request on, and it is off the chart.
 *
 * It needs no request, so a task can remove a port the same way.
 */
export async function retireFoundedPort(port: string, reason: RetiredPortNameRow['reason'], now = new Date()): Promise<RemovedPort | undefined> {
  const seeded = seededSpots()
  // Under the port's stock lock, so a trade or a restock under way finishes
  // first, and one that comes after finds the ship moved or the port gone.
  return withStockLock(port, async () => {
    const removed = removeFoundedPort(useDatabase(), { port, reason, seeded, now })
    if (!removed)
      return undefined
    await runWithTenant(toFoundedTenant(removed.row), async () => {
      await useTenantStorage('market').clear()
      await useTenantStorage('tavern').clear()
    })
    await invalidatePortLookup({ id: port })
    await dropCachedQuays()
    return removed
  })
}
