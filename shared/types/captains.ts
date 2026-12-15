import type { GoodId } from '../utils/goods'

/** Units of each good in a ship's hold. A good that is not carried is left out. */
export type Hold = Partial<Record<GoodId, number>>

/** A ship at sea: the port it left, and the port it is bound for. */
export interface Voyage {
  from: string
  to: string
}

/** What a captain is shown of themselves, on a host where they hold a session. */
export interface Captain {
  name: string
  coins: number
  hold: Hold
  /** How many units the hold takes in all. */
  holdSize: number
  /** The port the ship is docked at, or `null` while it is at sea. */
  port: string | null
  /** The voyage under way, or `null` while the ship is docked. */
  voyage: Voyage | null
  /** How many voyages the captain has started today. */
  voyages: number
  /** How many voyages a captain may start in a day. */
  voyagesPerDay: number
  /** The UTC day, as `YYYY-MM-DD`, that the coins, the hold and the voyages belong to. */
  day: string
}

/** What `/api/captain` answers: the captain signed on at this host, if any. */
export interface CaptainResponse {
  captain: Captain | null
}

/** What `/api/voyage` answers: where to take the docking ticket, and until when it holds. */
export interface VoyageResponse {
  /** The destination's `/dock`, with the ticket in the query. */
  url: string
  expiresAt: string
}

/**
 * Why `/dock` turned a ticket away: it is no ticket of this server, it is for
 * another host, it has expired, it docked already (or a newer ticket replaced
 * it), its captain has left the sea, or the harbour cannot check tickets at
 * the moment.
 */
export type DockingRefusal = 'invalid' | 'elsewhere' | 'expired' | 'used' | 'no-captain' | 'closed'

/**
 * Why `/harbour-master` turned a founding ticket away: as for a docking
 * ticket, without a captain to have left.
 */
export type FoundingTicketRefusal = Exclude<DockingRefusal, 'no-captain'>

/**
 * A ticket turned away, as the page it sends the browser to tells it: a
 * docking ticket at `/dock`, or with `founding` set, a founding ticket at
 * `/harbour-master`.
 */
export type DockingRefusalNotice
  = | {
    docking: DockingRefusal
    /** The port the ticket was issued in, where an expired ticket is issued again. */
    from?: string
    founding?: never
  }
  | { docking: FoundingTicketRefusal, founding: true, from?: never }
