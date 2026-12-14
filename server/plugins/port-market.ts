import { useServerHooks } from 'nuxt/server'
import type { MarketResponse, MarketView, Rumour } from '../../shared/types/market'
import { closedMarketView } from '../../shared/utils/market'
import type { DayMarket, Stock } from '../utils/economy'
import { writeStorageRow } from '../database/storage'
import type { PortMarket } from '../utils/market'

/**
 * Sets up a port's market once per request, as soon as the module has
 * resolved the port: the day's price table from a tenant cached function, the
 * stock and the tavern's rumour in tenant storage, and the ledger scoped to
 * the port. A trade moves the stock in its own transaction, through the row
 * that the port's tenant storage reads. Routes take it from
 * `event.context.market` and never choose a port themselves. Nothing is read until a route asks for it, so requests
 * that never trade cost nothing.
 */
export default defineNitroPlugin(() => {
  useServerHooks().hook('tenancy:resolved', ({ event, tenant }) => {
    if (!tenant)
      return

    const days = new Map<string, Promise<DayMarket | null>>()
    const market: PortMarket = {
      port: tenant,
      // The database is opened when a route first reads the ledger, so a port
      // whose database cannot be opened still serves its quay.
      get ledger() {
        return portLedger(useDatabase(), tenant.id)
      },
      stock: useTenantStorage<Stock>(event, 'market'),
      // The row `stock` reads, under the key the module gives the item, written
      // as Nitro's storage would write it.
      writeStock: (tx, day, stock) => writeStorageRow(tx, tenantStorageKey(event, 'market', stockKey(day)), JSON.stringify(stock)),
      tavern: useTenantStorage<Rumour>(event, 'tavern'),
      day: (day) => {
        let loaded = days.get(day)
        if (!loaded) {
          loaded = getDayMarket(event, day)
          days.set(day, loaded)
        }
        return loaded
      },
    }
    event.context.market = market

    // The market page renders on the server from `/api/market`, as this port
    // and with the captain's cookie: `tenantFetch` passes on the host the
    // port was resolved from, and forwards the cookie.
    event.context.loadMarket = async (): Promise<MarketView> => {
      const res = await tenantFetch(event, '/api/market')
      if (res.ok)
        return { open: true, market: await res.json() as MarketResponse }
      const body = await res.json().catch(() => null) as { data?: unknown } | null
      const closed = closedMarketView(res.status, body?.data)
      if (!closed)
        throw createError({ status: res.status, statusText: res.statusText })
      return closed
    }
  })
})
