import type { H3Event } from 'h3'
import type { Tenant, TenantStorage } from '#tenancy'
import type { MarketGood, MarketResponse, Rumour, SeaEvent } from '../../shared/types/market'
import { HOLD_SIZE } from '../../shared/utils/captains'
import type { SeaQueries } from '../database/open'
import { writeStorageRow } from '../database/storage'
import type { CaptainRow } from '../database/schema'
import { toCaptain } from './captains'
import type { DayMarket, Stock } from './economy'
import { buyPrice, dayEvent, dayMarket, GOOD_IDS, harbourFeeOn, normalStock, parseSeaEvent, parseSeedDay, sellPrice, tradeTotals } from './economy'
import { hearRumour, tellRumour } from './tavern'
import type { PortLedger } from './trades'
import { portLedger, toLedgerEntry } from './trades'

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
    return dayMarket(useDaySeed()!, seedDayOf(day), { id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter }, seaEventOn(day))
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
    fee: harbourFeeOn(port.private.harbourFee, port.id, event),
    event,
    captain: toCaptain(row),
    goods,
    ledger: ledger.recent().map(toLedgerEntry),
    rumour: rumour && tellRumour(rumour, now),
  }
}

/**
 * Construct services only in market handlers. The admitted tenant supplies
 * every key, including the row a trade must update in its SQLite transaction.
 */
export function usePortMarket(event: H3Event) {
  const port = requireTenant(event)
  return {
    port,
    ledger: portLedger(useDatabase(), port.id),
    stock: useTenantStorage<Stock>(event, 'market'),
    tavern: useTenantStorage<Rumour>(event, 'tavern'),
    day: (day: string) => getDayMarket(event, day),
    writeStock: (tx: SeaQueries, day: string, stock: Stock) =>
      writeStorageRow(tx, tenantStorageKey(event, 'market', stockKey(day)), JSON.stringify(stock)),
  }
}
