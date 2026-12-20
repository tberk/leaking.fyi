import { useServerHooks } from 'nuxt/server'
import type { MarketResponse, MarketView } from '../../shared/types/market'
import { closedMarketView } from '../../shared/utils/market'

/** Give the market page a server-side reader bound to this request. */
export default defineNitroPlugin(() => {
  useServerHooks().hook('tenancy:resolved', ({ event, tenant }) => {
    if (!tenant)
      return

    // A separate useFetch could resolve a new owner during a hostname handover.
    // Pin the port, forward the cookie and let the API check its own scope.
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
