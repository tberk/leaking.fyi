import type { PortMarket } from '../utils/market'

declare module 'h3' {
  interface H3EventContext {
    /** The market of the request's port, set by the `tenancy:resolved` hook. Absent on the apex. */
    market?: PortMarket
  }
}

export {}
