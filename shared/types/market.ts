import type { GoodId } from '../utils/goods'
import type { Captain } from './captains'

/**
 * What happens somewhere at sea on a day: a festival in a port, a storm over
 * it, or a blockade of it. One port has one each day. The kind and the port
 * are public; what the event does to prices is not.
 */
export type SeaEventKind = 'festival' | 'storm' | 'blockade'

export interface SeaEvent {
  kind: SeaEventKind
  /** The id of the port the event is at. */
  port: string
}

/** Today's event, with the name of its port. */
export interface TodayEvent extends SeaEvent {
  name: string
}

/** What `/api/today` answers: the UTC day, and its event, if the sea has one. */
export interface TodayResponse {
  day: string
  event: TodayEvent | null
}

/** A captain buys from a port's market, or sells to it. */
export type TradeSide = 'buy' | 'sell'

/** A good in a port's market, as a ship docked there is told it. */
export interface MarketGood {
  good: GoodId
  /** Units the port has in stock today. */
  stock: number
  /** What the next unit costs to buy, or `null` when the port has none left. */
  buy: number | null
  /** What the port pays for the next unit sold to it. */
  sell: number
  /** Units of the good in the captain's hold. */
  aboard: number
  /**
   * What buying 1, 2, … units costs in all, as far as the port's stock and
   * the hold's free space go: each unit bought makes the next one dearer.
   */
  buyTotals: number[]
  /** What selling 1, 2, … of the units aboard brings in all. */
  sellTotals: number[]
}

/** A trade in a port's ledger. */
export interface LedgerEntry {
  id: number
  /** The port the trade was made in. */
  port: string
  good: GoodId
  side: TradeSide
  units: number
  /** Coins paid or received for all units. */
  total: number
  at: string
}

/** What `/api/market` answers a ship docked at this port. */
export interface MarketResponse {
  port: string
  day: string
  /** The harbour fee a ship pays to dock here today. */
  fee: number
  /** Today's event at sea, wherever it is. */
  event: SeaEvent | null
  captain: Captain
  goods: MarketGood[]
  /** The latest trades in this port, newest first. */
  ledger: LedgerEntry[]
}

/**
 * Why the market does not answer: no captain is signed on at this host, or
 * the captain's ship is not docked here.
 */
export type MarketClosedReason = 'no-captain' | 'elsewhere' | 'at-sea'

/** The `data` of the error `/api/market` answers when it is closed to the captain. */
export interface MarketClosedData {
  market: MarketClosedReason
  /** Where the ship lies, when it is docked at another port. */
  port?: string
}

/** What the market page renders: the market, or why it is closed. */
export type MarketView
  = | { open: true, market: MarketResponse }
    | { open: false, reason: MarketClosedReason, port?: string }

/** The body of a trade. `total` is what the captain was quoted; prices that moved since are refused. */
export interface TradeRequest {
  good: GoodId
  side: TradeSide
  units: number
  total: number
}

/** What a trade answers: the trade, and the market after it. */
export interface TradeResponse {
  trade: LedgerEntry
  market: MarketResponse
}
