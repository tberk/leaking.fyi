import type { H3Event } from 'h3'
import type { Tenant, TenantStorage } from '#tenancy'
import type { MarketGood, MarketResponse, Rumour, SeaEvent } from '../../shared/types/market'
import { HOLD_SIZE } from '../../shared/utils/captains'
import type { SeaQueries } from '../database/open'
import type { CaptainRow } from '../database/schema'
import { toCaptain } from './captains'
import type { DayMarket, Stock } from './economy'
import { buyPrice, dayEvent, dayMarket, GOOD_IDS, harbourFeeOn, normalStock, parseSeaEvent, parseSeedDay, sellPrice, tradeTotals } from './economy'
import { hearRumour, tellRumour } from './tavern'
import type { PortLedger } from './trades'
import { toLedgerEntry } from './trades'

/**
 * A port's market as the server runs it: the day's prices from the secret
 * seed, the stock in tenant storage, and the ledger in the database.
 */

/** The key of the day's seed, or `null` when `NUXT_SEA_SECRET` is not set to at least 32 characters. */
export function useDaySeed(): Buffer | null {
  return useSeaKey('day-seed')
}

/**
 * The date the seed draws the prices, event and rumours of `day` from: `day`
 * itself, unless `NUXT_SEA_SEED_DAY` pins one date for every day, for tests.
 * Only the draw is pinned: days still turn at midnight UTC, with fresh stock,
 * rumours and captains' days.
 */
export function seedDayOf(day: string): string {
  return parseSeedDay(useRuntimeConfig().seaSeedDay) ?? day
}

/**
 * The event at sea on `day`, or `null` when there is none, or no seed to draw
 * it from. Events fall on seeded ports only, so founding a port changes no
 * day's draw.
 */
export function seaEventOn(day: string): SeaEvent | null {
  const ports = listSeededPorts().map(port => port.id)
  const pinned = parseSeaEvent(useRuntimeConfig().seaEvent, ports)
  if (pinned !== undefined)
    return pinned
  const seed = useDaySeed()
  return seed ? dayEvent(seed, seedDayOf(day), ports) : null
}

/** A request event, of h3 or of `nuxt/server`, as the module's helpers take it. */
type MarketEvent = NonNullable<Parameters<typeof requireTenant>[0]>

/**
 * The day's price table of the port, kept per port and day. The port is the
 * request's when an event is given, or else the one of `runWithTenant()`, as
 * in the restock task. Its server-only `wants` sets which goods are dear, and
 * its `charter` how much stock it holds.
 */
const cachedDayMarket = defineTenantCachedFunction(
  (event: MarketEvent | undefined, day: string): DayMarket => {
    const port = event ? requireTenant(event) : requireTenant()
    return dayMarket(useDaySeed()!, seedDayOf(day), { id: port.id, produces: port.public.produces, wants: port.wants, charter: port.charter }, seaEventOn(day))
  },
  {
    name: 'day-market',
    group: 'market',
    // A day's table never changes; a new day is a new key.
    maxAge: 24 * 60 * 60,
    getKey: (_event, day) => day,
  },
)

/** The day's price table of the port, or `null` without a seed. */
export async function getDayMarket(event: MarketEvent | undefined, day: string): Promise<DayMarket | null> {
  if (!useDaySeed())
    return null
  return cachedDayMarket(event, day)
}

/** The storage key of a day's stock: a day starts with normal stock. */
export function stockKey(day: string): string {
  return `stock:${day}`
}

/** The port's stock on `day`, from its tenant storage, or the day's normal stock before any trade. */
export async function readStock(storage: TenantStorage<Stock>, day: string, market: DayMarket): Promise<Stock> {
  return { ...normalStock(market), ...await storage.getItem<Stock>(stockKey(day)) }
}

/**
 * What the market tells a ship docked at the port: each good's stock, its
 * prices and the totals of a trade of any size the hold allows, today's fee,
 * the latest trades in the ledger, and the tavern's rumour of the day.
 */
export async function buildMarket(options: {
  port: Readonly<Tenant>
  ledger: PortLedger
  stock: TenantStorage<Stock>
  tavern: TenantStorage<Rumour>
  market: DayMarket
  row: CaptainRow
  day: string
}): Promise<MarketResponse> {
  const { port, ledger, market, row, day } = options
  const stock = await readStock(options.stock, day, market)
  const event = seaEventOn(day)
  const now = new Date()
  const rumour = await hearRumour(options.tavern, port.id, day, now)
  const unitsAboard = Object.values(row.hold).reduce((sum, units) => sum + (units ?? 0), 0)
  const room = Math.max(0, HOLD_SIZE - unitsAboard)

  const goods = GOOD_IDS.map((good): MarketGood => {
    const entry = market[good]
    const inStock = stock[good]
    const aboard = row.hold[good] ?? 0
    return {
      good,
      stock: inStock,
      buy: inStock > 0 ? buyPrice(entry, inStock) : null,
      sell: sellPrice(entry, inStock),
      aboard,
      buyTotals: tradeTotals(entry, inStock, 'buy', room),
      sellTotals: tradeTotals(entry, inStock, 'sell', aboard),
    }
  })

  return {
    port: port.id,
    day,
    fee: harbourFeeOn(port.harbourFee, port.id, event),
    event,
    captain: toCaptain(row),
    goods,
    ledger: ledger.recent().map(toLedgerEntry),
    rumour: rumour && tellRumour(rumour, now),
  }
}

/**
 * A port's market for one request: the port, its ledger, its stock and the
 * day's prices, all scoped to the request's port. The `tenancy:resolved` hook
 * sets it on `event.context.market` (see `server/plugins/port-market.ts`), so
 * routes take it from there and never pick a port themselves.
 */
export interface PortMarket {
  port: Readonly<Tenant>
  ledger: PortLedger
  stock: TenantStorage<Stock>
  /**
   * Writes the port's stock of `day` in a transaction of the sea's database,
   * under the key `stock` reads it from, so a trade moves it in the
   * transaction that writes the trade.
   */
  writeStock: (tx: SeaQueries, day: string, stock: Stock) => void
  /** The port's tavern, which keeps the day's rumour. */
  tavern: TenantStorage<Rumour>
  /** The day's price table, loaded once per request and day. */
  day: (day: string) => Promise<DayMarket | null>
}

/** The request's port market, or a 404 on the apex, which has none. */
export function usePortMarket(event: H3Event): PortMarket {
  const market = event.context.market
  if (!market)
    throw createError({ status: 404, statusText: 'There is no market here' })
  return market
}
