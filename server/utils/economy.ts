import { createHmac } from 'node:crypto'
import type { SeaEvent, SeaEventKind, TradeSide } from '../../shared/types/market'
import type { GoodId } from '../../shared/utils/goods'
import { GOODS } from '../../shared/utils/goods'

/**
 * The economy of the sea: every number that sets prices, stock and fees, and
 * the pure functions that use them. Nothing here reads a request, the
 * database or storage, so the simulation script can play days with it.
 *
 * Prices are set per port and day from a secret seed: the code is public, so
 * a seed from the date alone would let anyone work out every port's prices
 * ahead of time. The same day is the same puzzle for every captain.
 */

/** A good's price at a port that neither produces nor wants it, before the day's jitter. */
export const BASE_PRICES: Record<GoodId, number> = {
  salt: 8,
  fish: 10,
  timber: 12,
  wool: 14,
  iron: 16,
  tea: 18,
}

/** How a port stands to a good: it produces it, wants it, or neither. */
export type GoodRole = 'produced' | 'wanted' | 'other'

/** The range of a good's day price, as a share of its base price, by the port's role. */
export const PRICE_BANDS: Record<GoodRole, readonly [number, number]> = {
  produced: [0.5, 0.7],
  wanted: [1.4, 1.8],
  other: [0.85, 1.15],
}

/**
 * How much dearer a port's wanted goods are on the day of its festival. The
 * chart names the festival, so a larger markup makes it the obvious place to
 * sell: at 1.25 the day's best route sailed there on nine festival days in
 * ten, at 1.08 on about two in five (`pnpm simulate`).
 */
export const FESTIVAL_MARKUP = 1.08

/** How many times the harbour fee a ship pays to dock during a storm. */
export const STORM_FEE_FACTOR = 2

/** The stock a port holds of a good at the start of each day, by its role. */
export const NORMAL_STOCK: Record<GoodRole, number> = {
  produced: 80,
  wanted: 20,
  other: 40,
}

/**
 * The share of `NORMAL_STOCK` that a port without the sea's charter holds: a
 * founded port's market is smaller, with half as much of each good to sell.
 * Each unit moves its prices as far as anywhere else, from a smaller start.
 */
export const UNCHARTERED_STOCK_SHARE = 0.5

/**
 * How far each unit of stock away from normal moves a price: 3 % a unit, so
 * the first units of a cargo earn well and the last of a full hold barely.
 * With `SELL_SHARE`, it sets how much a good day earns: the greedy captain of
 * `pnpm simulate` ends its median day near 500 coins from 100.
 */
export const PRICE_IMPACT = 0.03

/** The cheapest and the dearest a price may be, as a share of the day price. */
export const PRICE_FACTOR_LIMITS = [0.25, 3] as const

/**
 * The share of its own price that a port pays for a unit sold to it. It cuts
 * every route's margin alike, where a steeper `PRICE_IMPACT` alone favours the
 * routes on which two goods are both cheap and dear, and makes one of them the
 * day's best on two days in five (`pnpm simulate`).
 */
export const SELL_SHARE = 0.78

/** The share of the gap to normal stock that each restock closes. */
export const RESTOCK_SHARE = 1 / 3

/** The kinds of event a day can have, each as likely as the others. */
export const SEA_EVENT_KINDS: readonly SeaEventKind[] = ['festival', 'storm', 'blockade']

/** A good as a port trades it on one day. */
export interface DayGood {
  role: GoodRole
  /** The day's price at normal stock, in coins, before rounding. */
  price: number
  /** The stock the day starts with, which restocks move back to. */
  normalStock: number
}

/** Every good as one port trades it on one day. */
export type DayMarket = Record<GoodId, DayGood>

/** Units of each good a port has in stock. */
export type Stock = Record<GoodId, number>

/** What the economy needs to know of a port. */
export interface EconomyPort {
  id: string
  produces: readonly GoodId[]
  wants: readonly GoodId[]
  /** Whether it holds the sea's charter, and with it the full normal stock. */
  charter: boolean
}

export const GOOD_IDS = Object.keys(GOODS) as GoodId[]

/**
 * A number in [0, 1) drawn from the seed for `labels`: the same seed and
 * labels give the same number, and any other label an unrelated one.
 */
export function seaRandom(seed: Buffer, ...labels: string[]): number {
  const digest = createHmac('sha256', seed).update(labels.join('|')).digest()
  return digest.readUIntBE(0, 6) / 2 ** 48
}

/** What a port's tavern hears about on a day: one good at another port, and which price of it. */
export interface RumourSubject {
  port: string
  good: GoodId
  side: TradeSide
}

/**
 * What the tavern of `port` hears about on `day`: another port of `ports`,
 * one good and one side of its price, each drawn evenly from the seed. `null`
 * when there is no other port to hear of.
 */
export function rumourSubject(seed: Buffer, day: string, port: string, ports: readonly string[]): RumourSubject | null {
  const others = ports.filter(other => other !== port)
  if (!others.length)
    return null
  return {
    port: others[Math.floor(seaRandom(seed, day, 'rumour', port, 'port') * others.length)]!,
    good: GOOD_IDS[Math.floor(seaRandom(seed, day, 'rumour', port, 'good') * GOOD_IDS.length)]!,
    side: seaRandom(seed, day, 'rumour', port, 'side') < 0.5 ? 'buy' : 'sell',
  }
}

/** The day's event: one port of `ports`, and one kind, drawn from the seed. */
export function dayEvent(seed: Buffer, day: string, ports: readonly string[]): SeaEvent | null {
  if (!ports.length)
    return null
  const port = ports[Math.floor(seaRandom(seed, day, 'event', 'port') * ports.length)]!
  const kind = SEA_EVENT_KINDS[Math.floor(seaRandom(seed, day, 'event', 'kind') * SEA_EVENT_KINDS.length)]!
  return { kind, port }
}

export function goodRole(port: EconomyPort, good: GoodId): GoodRole {
  if (port.produces.includes(good))
    return 'produced'
  if (port.wants.includes(good))
    return 'wanted'
  return 'other'
}

/** The stock a port starts each day with of a good of `role`: half of it without the charter. */
export function normalStockOf(role: GoodRole, charter: boolean): number {
  return charter ? NORMAL_STOCK[role] : Math.round(NORMAL_STOCK[role] * UNCHARTERED_STOCK_SHARE)
}

/**
 * How a port trades every good on `day`: produced goods cheap, wanted goods
 * dear, the others near their base price, each at a point of its band drawn
 * from the seed, and wanted goods dearer still on the day of the port's
 * festival. A port without the charter starts the day with half the stock.
 */
export function dayMarket(seed: Buffer, day: string, port: EconomyPort, event: SeaEvent | null): DayMarket {
  const festival = event?.kind === 'festival' && event.port === port.id
  const market = {} as DayMarket
  for (const good of GOOD_IDS) {
    const role = goodRole(port, good)
    const [low, high] = PRICE_BANDS[role]
    let price = BASE_PRICES[good] * (low + (high - low) * seaRandom(seed, day, port.id, good))
    if (festival && role === 'wanted')
      price *= FESTIVAL_MARKUP
    market[good] = { role, price: Math.round(price * 100) / 100, normalStock: normalStockOf(role, port.charter) }
  }
  return market
}

/** The stock a port starts the day with. */
export function normalStock(market: DayMarket): Stock {
  const stock = {} as Stock
  for (const good of GOOD_IDS)
    stock[good] = market[good].normalStock
  return stock
}

/**
 * The share of the day price a good costs at a stock level: each unit below
 * normal makes it `PRICE_IMPACT` dearer, each unit above as much cheaper,
 * within limits.
 */
export function priceFactor(good: DayGood, stock: number): number {
  const factor = 1 + PRICE_IMPACT * (good.normalStock - stock)
  return Math.min(PRICE_FACTOR_LIMITS[1], Math.max(PRICE_FACTOR_LIMITS[0], factor))
}

/** What a unit costs to buy from a port that holds `stock` of it. */
export function buyPrice(good: DayGood, stock: number): number {
  return Math.max(1, Math.round(good.price * priceFactor(good, stock)))
}

/**
 * What a port that holds `stock` pays for one more unit: a share of its price
 * once the unit is in its stock, so buying a unit and selling it back in the
 * same port always loses coins.
 */
export function sellPrice(good: DayGood, stock: number): number {
  return Math.max(1, Math.floor(SELL_SHARE * good.price * priceFactor(good, stock + 1)))
}

/**
 * What trading 1, 2, … up to `units` units costs or brings in all, unit by
 * unit, as each one moves the stock. Buying stops where the stock runs out.
 */
export function tradeTotals(good: DayGood, stock: number, side: TradeSide, units: number): number[] {
  const totals: number[] = []
  let total = 0
  for (let i = 0; i < units; i++) {
    if (side === 'buy') {
      if (stock - i <= 0)
        break
      total += buyPrice(good, stock - i)
    }
    else {
      total += sellPrice(good, stock + i)
    }
    totals.push(total)
  }
  return totals
}

/**
 * A trade of `units` units with a port that holds `stock`: what it costs or
 * brings, and the stock after it. `null` when the port has too few to sell.
 */
export function quoteTrade(good: DayGood, stock: number, side: TradeSide, units: number): { total: number, stock: number } | null {
  const totals = tradeTotals(good, stock, side, units)
  if (totals.length < units)
    return null
  return { total: totals.at(-1) ?? 0, stock: side === 'buy' ? stock - units : stock + units }
}

/** The stock after one restock: a share of the way back to normal, at least a unit. */
export function restock(stock: number, normal: number): number {
  const gap = normal - stock
  if (gap === 0)
    return stock
  const step = Math.max(1, Math.round(Math.abs(gap) * RESTOCK_SHARE))
  return gap > 0 ? Math.min(normal, stock + step) : Math.max(normal, stock - step)
}

/** The harbour fee a port charges on a day: doubled in a storm. */
export function harbourFeeOn(fee: number, port: string, event: SeaEvent | null): number {
  return event?.kind === 'storm' && event.port === port ? fee * STORM_FEE_FACTOR : fee
}

/** Whether ships may sail to `port` on a day: not while it is blockaded. */
export function isBlockaded(port: string, event: SeaEvent | null): boolean {
  return event?.kind === 'blockade' && event.port === port
}

/**
 * Reads `NUXT_SEA_EVENT`, which pins the event of every day for tests:
 * `<kind>:<port>`, such as `storm:tidemoor`, or `none` for days without one.
 * `undefined` when it is not set, and the seed draws the event.
 */
export function parseSeaEvent(value: unknown, ports: readonly string[]): SeaEvent | null | undefined {
  const text = String(value ?? '').trim()
  if (!text)
    return undefined
  if (text === 'none')
    return null
  const [kind, port, ...rest] = text.split(':')
  if (!SEA_EVENT_KINDS.includes(kind as SeaEventKind) || !port || !ports.includes(port) || rest.length)
    throw new Error(`[leaking.fyi] NUXT_SEA_EVENT must be "none" or "<festival|storm|blockade>:<port>", not "${text}".`)
  return { kind: kind as SeaEventKind, port }
}

/**
 * Reads `NUXT_SEA_SEED_DAY`, which pins for tests the date the seed draws
 * every day's prices, event and rumours from, as `YYYY-MM-DD`. `undefined`
 * when it is not set, and each day draws from its own date.
 */
export function parseSeedDay(value: unknown): string | undefined {
  const text = String(value ?? '').trim()
  if (!text)
    return undefined
  const date = /^\d{4}-\d{2}-\d{2}$/.test(text) ? new Date(`${text}T00:00:00Z`) : null
  if (!date || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text)
    throw new Error(`[leaking.fyi] NUXT_SEA_SEED_DAY must be a date as "YYYY-MM-DD", not "${text}".`)
  return text
}
