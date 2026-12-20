import type { Stock } from '../../utils/economy'
import { utcDay } from '../../../shared/utils/captains'

/**
 * Moves every port's stock a share of the way back to the day's normal
 * stock, so the prices that trades moved drift back, and removes the stock of
 * earlier days. There is no request, so each port's work runs inside
 * `runWithTenant()`, which scopes its tenant storage and cached functions.
 */
export default defineScheduledTask({
  meta: {
    name: 'market:restock',
    description: 'Moves every port\'s stock back towards normal',
  },
  async run() {
    const day = utcDay(new Date())
    const restocked: string[] = []
    // Founded ports are not in the module's `tenants`, so each port is passed
    // as the tenant itself rather than by its id.
    for (const port of seaPorts()) {
      const { id } = port
      await runWithTenant(port, async () => {
        const prices = await getDayMarket(undefined, day)
        if (!prices)
          return
        const storage = useTenantStorage<Stock>('market')
        const gone = await withStockLock(id, async () => {
          // A founded port closed since the list was read keeps no stock.
          if (port.public.founded && !findFoundedPort(useDatabase(), id))
            return true
          const stock = await readStock(storage, day, prices)
          const next = { ...stock }
          for (const good of GOOD_IDS)
            next[good] = restock(stock[good], prices[good].normalStock)
          await storage.setItem(stockKey(day), next)
          return false
        })
        if (gone)
          return
        for (const key of await storage.getKeys('stock')) {
          if (key !== stockKey(day))
            await storage.removeItem(key)
        }
        restocked.push(id)
      })
    }
    return { result: { day, restocked } }
  },
})
