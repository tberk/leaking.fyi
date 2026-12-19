import type { GoodId } from '../utils/goods'
import type { PortLanguage } from '../utils/languages'

declare module '#tenancy' {
  /** What every visitor may see of a port: it is in the page payload. */
  interface TenantPublicData {
    /** The routing label. Only seeded ports use it as their ID. */
    slug: string
    name: string
    /** The flag colour, as a hex colour such as `#c2410c`. */
    flag?: string
    /** Where the port sits on the sea chart, in the chart's 1000 × 600 grid. */
    chart: { x: number, y: number }
    produces: GoodId[]
    /**
     * The language the port's pages speak, from the first paint: picked at the
     * harbour office for a founded port.
     */
    language: PortLanguage
    /** Set on a port founded at the harbour office; seeded ports leave it out. */
    founded?: true
  }

  /** What stays on the server: it never reaches the browser. */
  interface TenantPrivateData {
    /** Published separately on fresh pages so the cached snapshot never freezes a dashboard edit. */
    editableFlag?: string
    /** Coins a ship pays to dock. */
    harbourFee: number
    wants: GoodId[]
    /**
     * Whether the port holds the sea's charter, its plan: seeded ports do,
     * and trade the full normal stock; a founded port has no way to get one,
     * and trades half of it.
     */
    charter: boolean
    /**
     * A value that exists only to be looked for. The leak report searches every
     * page, payload and API response for the canaries of all ports, so a
     * server-only field that reaches the browser shows up as a failed check.
     */
    canary: string
  }
}

export {}
