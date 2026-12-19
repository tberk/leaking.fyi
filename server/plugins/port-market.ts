import { useServerHooks } from 'nuxt/server'
import type { MarketResponse, MarketView } from '../../shared/types/market'
import { closedMarketView } from '../../shared/utils/market'

/** Give tenant pages a pinned server-side reader for their own market. */
export default defineNitroPlugin(() => {
  useServerHooks().hook('tenancy:resolved', ({ event, tenant }) => {
    if (!tenant)
      return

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
