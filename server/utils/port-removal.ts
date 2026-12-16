import { ABANDONED_AFTER_MS } from '../../shared/utils/harbour-office'
import type { RetiredPortNameRow } from '../database/schema'
import type { RemovedPort } from './founded-ports'
import { forgetRestedPortNames, listAbandonedPorts, removeFoundedPort, toFoundedTenant } from './founded-ports'

/**
 * Removing a founded port from the sea, as its harbour master closing it and
 * the abandonment task do: the database's part in one transaction (see
 * `removeFoundedPort`), then the lookup resolver's cached answer for it and
 * the cached pages that drew it, and its tenant storage last. Its host is uncharted
 * waters from the next request on, and it is off the chart.
 *
 * It needs no request, so a task removes a port the same way. With
 * `idleSince`, the port is removed only if it has had no trade since then.
 */
export async function retireFoundedPort(
  port: string,
  reason: RetiredPortNameRow['reason'],
  options: { now?: Date, idleSince?: Date } = {},
): Promise<RemovedPort | undefined> {
  const { now = new Date(), idleSince } = options
  const seeded = seededSpots()
  // Under the port's stock lock, so a trade or a restock under way finishes
  // first, and one that comes after finds the ship moved or the port gone.
  return withStockLock(port, async () => {
    const removed = removeFoundedPort(useDatabase(), { port, reason, seeded, now, idleSince })
    if (!removed)
      return undefined
    // The order of the lookup resolver guide: the row is gone, so the cached
    // answer goes next, and no later request resolves the port; its storage
    // is cleared last, when no such request can write to it again.
    await invalidateTenant({ id: port })
    await dropCachedQuays()
    await runWithTenant(toFoundedTenant(removed.row), async () => {
      await useTenantStorage('market').clear()
      await useTenantStorage('tavern').clear()
    })
    return removed
  })
}

/** What a run of the abandonment task did. */
export interface AbandonmentRun {
  /** The founded ports it removed, as abandoned. */
  abandoned: RemovedPort[]
  /** How many names of ports gone earlier had rested, and were forgotten. */
  forgotten: number
}

/**
 * Removes every founded port that has had no trade for `ABANDONED_AFTER_MS`,
 * as of `now`, the way closing one does, and forgets the names that have
 * rested. Seeded ports are not in the database's `ports`, so they are never
 * abandoned. A port that trades while the run is under way stays.
 */
export async function abandonIdlePorts(now = new Date()): Promise<AbandonmentRun> {
  const db = useDatabase()
  const idleSince = new Date(now.getTime() - ABANDONED_AFTER_MS)
  const abandoned: RemovedPort[] = []
  for (const row of listAbandonedPorts(db, now)) {
    const removed = await retireFoundedPort(row.id, 'abandoned', { now, idleSince })
    if (removed)
      abandoned.push(removed)
  }
  return { abandoned, forgotten: forgetRestedPortNames(db, now) }
}
