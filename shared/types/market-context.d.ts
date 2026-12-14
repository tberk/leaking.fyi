import type { MarketView } from './market'

declare module 'h3' {
  interface H3EventContext {
    /**
     * Renders the market page on the server: fetches `/api/market` as the
     * request's port with the captain's cookie. Set by the `tenancy:resolved`
     * hook on a port's requests (see `server/plugins/port-market.ts`).
     */
    loadMarket?: () => Promise<MarketView>
  }
}

export {}
