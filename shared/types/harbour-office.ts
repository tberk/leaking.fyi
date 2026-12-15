import type { PublicTenant } from '#tenancy'
import type { ChartPoint, PortLanguage } from '../utils/harbour-office'
import type { GoodId } from '../utils/goods'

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
}

/** What `/api/harbour-master` answers: whether this browser holds the port's harbour master's cookie. */
export interface HarbourMasterResponse {
  harbourMaster: boolean
}
