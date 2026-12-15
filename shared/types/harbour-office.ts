import type { PublicTenant } from '#tenancy'
import type { ChartPoint } from '../utils/harbour-office'
import type { PortLanguage } from '../utils/languages'
import type { GoodId } from '../utils/goods'
import type { LedgerEntry } from './market'

/** What a founder asks the harbour office for: every field a pick from its lists. */
export interface FoundingRequest {
  /** The port's name from the word lists, which is its id and the first label of its host. */
  name: string
  /** A free anchorage on the sea chart. */
  chart: ChartPoint
  produces: GoodId[]
  wants: GoodId[]
  flag: string
  language: PortLanguage
  /** The harbour fee, in coins. */
  fee: number
}

/** What `POST /api/harbour-office` answers: the new port, and where its harbour master takes office. */
export interface FoundingResponse {
  port: PublicTenant
  /** The new port's `/harbour-master`, with the founding ticket in the query. */
  url: string
  expiresAt: string
}

/**
 * Why the harbour office refused a founding: it is closed, the sea holds as
 * many founded ports as it may, the name or the spot was taken first, or this
 * address founded its share of ports this hour.
 */
export type FoundingRefusal = 'closed' | 'full' | 'name-taken' | 'spot-taken' | 'too-many'

/** What `GET /api/harbour-office` answers: whether the office founds ports, and how many it has. */
export interface HarbourOfficeStatus {
  /** `null` while ports can be founded, or why none can. */
  closed: 'closed' | 'full' | null
  founded: number
  limit: number
  /** The names of ports that are gone and still rest, which are not founded again for 30 days. */
  retired: string[]
}

/** What `/api/harbour-master` answers: whether this browser holds the port's harbour master's cookie. */
export interface HarbourMasterResponse {
  harbourMaster: boolean
}

/** What the harbour master of a port may change on its dashboard: each a pick, as at the harbour office. */
export interface PortSettings {
  /** The harbour fee, in coins. */
  fee: number
  /** The flag colour, one of the office's. */
  flag: string
}

/**
 * What `/api/dashboard` answers the harbour master of a port: the port as the
 * server knows it, its server-only data included, what it has earned, and its
 * ledger. Only the harbour master is told; the page is never cached.
 */
export interface DashboardResponse {
  port: {
    id: string
    name: string
    flag: string
    chart: ChartPoint
    produces: GoodId[]
    wants: GoodId[]
    fee: number
    language: PortLanguage
    /** Whether it holds the sea's charter: a founded port never does. */
    charter: boolean
    foundedAt: string
  }
  /** The harbour fees ships have paid to dock here, and how many ships docked. */
  fees: { earned: number, dockings: number }
  /** The trades made in this port and no other, the newest first, and how many there are in all. */
  ledger: { count: number, entries: LedgerEntry[] }
  /**
   * The seeded port nearest to this one: if the port goes, a ship docked here
   * moves to the port it last sailed from, or here when it signed on here.
   */
  movesTo: string
  /** When the port is abandoned unless a ship trades here first: 24 hours after the latest trade, or the founding. */
  abandonedAt: string
}

/** Why the dashboard was refused: this browser holds no harbour master's cookie of this port. */
export type DashboardRefusal = 'not-harbour-master'

/** What `DELETE /api/dashboard` answers once the port is closed. */
export interface ClosedPortResponse {
  closed: string
  /** How many ships lay docked there and were moved, and how many went to each port. */
  moved: number
  movedTo: { port: string, ships: number }[]
  /** How many ships were bound for it and were turned back. */
  turnedBack: number
}
