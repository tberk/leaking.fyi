import type { SeaEvent } from '../shared/types/market'
import { HOLD_SIZE, STARTING_COINS, unitsAboard, VOYAGES_PER_DAY } from '../shared/utils/captains'
import { isBlockaded } from '../shared/utils/market'
import type { GoodId } from '../shared/utils/goods'
import type { DayGood, DayMarket, EconomyPort, Stock } from '../server/utils/economy'
import { buyPrice, dayEvent, dayMarket, GOOD_IDS, harbourFeeOn, normalStock, quoteTrade, sellPrice, seaRandom } from '../server/utils/economy'

/**
 * Plays captains through days of the sea with the real economy: the same
 * prices, events, fees and price moves as the server, from the same seed.
 * Nothing here reads a request, the database or storage.
 *
 * Each captain plays a day alone, on a sea at the day's normal stock, as a
 * captain who sails early would find it. The restock task is not played: it
 * runs every ten minutes, and a day of twelve voyages takes a few.
 */

/** The seed CI runs with. Any other is as good; this one is fixed so runs compare. */
export const SIMULATION_SEED = 'leaking.fyi simulation seed, not a secret'

/** What the simulation needs to know of a port. */
export interface SimulatedPort extends EconomyPort {
  harbourFee: number
}

/** A trade a captain makes in one port. */
export interface SimulatedTrade {
  good: GoodId
  units: number
  /** Coins paid or received for all units. */
  total: number
}

/** A voyage and the trades around it: bought in `from`, sold in `to`. */
export interface SimulatedLeg {
  from: string
  to: string
  bought: SimulatedTrade[]
  fee: number
  sold: SimulatedTrade[]
  /** What the leg earned: sold, less bought, less the fee. */
  profit: number
}

/** How a captain plays: the best trade for the next voyage, or any trade at all. */
export type Strategy = 'greedy' | 'random'

/** One captain's day. */
export interface CaptainDay {
  strategy: Strategy
  start: string
  legs: SimulatedLeg[]
  /** The coins at the end of the day: the day's score. */
  score: number
}

/** Frozen day market for a port, safe to share across `SeaDay.fresh()` copies. */
export type ReadonlyDayMarket = Readonly<Record<GoodId, Readonly<DayGood>>>

function freezeMarket(market: DayMarket): ReadonlyDayMarket {
  for (const good of GOOD_IDS)
    Object.freeze(market[good])
  return Object.freeze(market)
}

/** A day of the sea: its event, each port's prices, and each port's stock as captains trade. */
export class SeaDay {
  readonly ports: ReadonlyMap<string, SimulatedPort>
  readonly markets: ReadonlyMap<string, ReadonlyDayMarket>
  readonly stock = new Map<string, Stock>()

  constructor(
    readonly seed: Buffer,
    readonly day: string,
    ports: readonly SimulatedPort[],
    /** The day's event: drawn from the seed when not given, `null` for none. */
    readonly event: SeaEvent | null = dayEvent(seed, day, ports.map(port => port.id)),
    markets?: ReadonlyMap<string, ReadonlyDayMarket>,
  ) {
    this.ports = new Map(ports.map(port => [port.id, port]))
    if (markets) {
      this.markets = markets
      for (const [id, market] of markets)
        this.stock.set(id, normalStock(market))
    }
    else {
      const built = new Map<string, ReadonlyDayMarket>()
      for (const port of ports) {
        const market = freezeMarket(dayMarket(seed, day, port, event))
        built.set(port.id, market)
        this.stock.set(port.id, normalStock(market))
      }
      this.markets = built
    }
  }

  /** A copy of this day with every port back at normal stock, reusing frozen markets. */
  fresh(): SeaDay {
    return new SeaDay(this.seed, this.day, [...this.ports.values()], this.event, this.markets)
  }

  /** The ports a ship at `from` may sail to: every other port that is not blockaded. */
  destinations(from: string): string[] {
    return [...this.ports.keys()].filter(port => port !== from && !isBlockaded(port, this.event))
  }

  /** The fee a ship pays to dock at `port` today. */
  fee(port: string): number {
    return harbourFeeOn(this.ports.get(port)!.harbourFee, port, this.event)
  }

  /** What the next unit of `good` costs at `port`, or `null` when it has none. */
  nextBuy(port: string, good: GoodId, bought = 0): number | null {
    const stock = this.stock.get(port)![good] - bought
    return stock > 0 ? buyPrice(this.markets.get(port)![good], stock) : null
  }

  /** What `port` pays for the next unit of `good`, after `sold` more are sold to it. */
  nextSell(port: string, good: GoodId, sold = 0): number {
    return sellPrice(this.markets.get(port)![good], this.stock.get(port)![good] + sold)
  }

  /** Trades at `port` as the server does, moving its stock. `null` when it has too few to sell. */
  trade(port: string, good: GoodId, side: 'buy' | 'sell', units: number): SimulatedTrade | null {
    const stock = this.stock.get(port)!
    const quote = quoteTrade(this.markets.get(port)![good], stock[good], side, units)
    if (!quote)
      return null
    stock[good] = quote.stock
    return { good, units, total: quote.total }
  }
}

/** A captain on the sea: where the ship lies, its coins and its hold. */
interface Ship {
  port: string
  coins: number
  hold: Partial<Record<GoodId, number>>
}

/** Sells everything aboard at the port the ship lies in. */
function sellAll(sea: SeaDay, ship: Ship): SimulatedTrade[] {
  const sold: SimulatedTrade[] = []
  for (const good of GOOD_IDS) {
    const units = ship.hold[good] ?? 0
    if (!units)
      continue
    const trade = sea.trade(ship.port, good, 'sell', units)!
    ship.coins += trade.total
    sold.push(trade)
  }
  ship.hold = {}
  return sold
}

/** Buys `units` of `good` at the port the ship lies in, as far as coins, hold and stock go. */
function buy(sea: SeaDay, ship: Ship, good: GoodId, units: number): SimulatedTrade | null {
  if (units <= 0)
    return null
  const trade = sea.trade(ship.port, good, 'buy', units)
  if (!trade || trade.total > ship.coins || unitsAboard(ship.hold) + units > HOLD_SIZE)
    throw new Error(`[simulation] cannot buy ${units} ${good} at ${ship.port}`)
  ship.coins -= trade.total
  ship.hold[good] = (ship.hold[good] ?? 0) + units
  return trade
}

/** A plan for one voyage: what to buy here and where to sell it, and what it is expected to earn. */
interface Plan {
  to: string
  cargo: Partial<Record<GoodId, number>>
  profit: number
}

/**
 * The best cargo to carry from `from` to `to`: unit by unit, the good that
 * earns the most at `to` over what it costs here, while one still earns
 * something and the coins and the hold allow.
 */
export function bestCargo(sea: SeaDay, from: string, to: string, coins: number, room = HOLD_SIZE): Plan {
  const cargo: Partial<Record<GoodId, number>> = {}
  let spent = 0
  let profit = -sea.fee(to)
  for (let unit = 0; unit < room; unit++) {
    let best: { good: GoodId, cost: number, margin: number } | null = null
    for (const good of GOOD_IDS) {
      const units = cargo[good] ?? 0
      const cost = sea.nextBuy(from, good, units)
      if (cost === null || spent + cost > coins)
        continue
      const margin = sea.nextSell(to, good, units) - cost
      if (margin > 0 && (!best || margin > best.margin))
        best = { good, cost, margin }
    }
    if (!best)
      break
    cargo[best.good] = (cargo[best.good] ?? 0) + 1
    spent += best.cost
    profit += best.margin
  }
  return { to, cargo, profit }
}

/** Sails the ship to `to` with what it bought, pays the fee and sells everything there. */
function sail(sea: SeaDay, ship: Ship, to: string, bought: SimulatedTrade[]): SimulatedLeg {
  const from = ship.port
  const before = ship.coins + bought.reduce((sum, trade) => sum + trade.total, 0)
  const fee = Math.min(sea.fee(to), ship.coins)
  ship.coins -= fee
  ship.port = to
  const sold = sellAll(sea, ship)
  return { from, to, bought, fee, sold, profit: ship.coins - before }
}

/**
 * A captain who plans one voyage ahead: before each voyage, the cargo and
 * destination that earn the most, fee included. The captain stays in port
 * when no voyage earns anything.
 */
function playGreedy(sea: SeaDay, ship: Ship): SimulatedLeg[] {
  const legs: SimulatedLeg[] = []
  for (let voyage = 0; voyage < VOYAGES_PER_DAY; voyage++) {
    let best: Plan | null = null
    for (const to of sea.destinations(ship.port)) {
      const plan = bestCargo(sea, ship.port, to, ship.coins)
      if (!best || plan.profit > best.profit)
        best = plan
    }
    if (!best || best.profit <= 0)
      break
    const bought = GOOD_IDS.flatMap(good => buy(sea, ship, good, best.cargo[good] ?? 0) ?? [])
    legs.push(sail(sea, ship, best.to, bought))
  }
  return legs
}

/**
 * A captain who knows nothing: before each voyage, one good picked at random,
 * as many units of it as a random share of the coins buys, and a port picked
 * at random to sell it in. Sails every voyage of the day.
 */
function playRandom(sea: SeaDay, ship: Ship, random: () => number): SimulatedLeg[] {
  const legs: SimulatedLeg[] = []
  for (let voyage = 0; voyage < VOYAGES_PER_DAY; voyage++) {
    const destinations = sea.destinations(ship.port)
    if (!destinations.length)
      break
    const good = GOOD_IDS[Math.floor(random() * GOOD_IDS.length)]!
    const budget = ship.coins * random()
    let units = 0
    let cost = 0
    while (units < HOLD_SIZE) {
      const next = sea.nextBuy(ship.port, good, units)
      if (next === null || cost + next > budget)
        break
      cost += next
      units++
    }
    const bought = [buy(sea, ship, good, units)].filter(trade => trade !== null)
    legs.push(sail(sea, ship, destinations[Math.floor(random() * destinations.length)]!, bought))
  }
  return legs
}

/**
 * Plays one captain's day from `start`, on the sea as `sea` holds it, and
 * moves its stock with every trade. `random` draws the random captain's
 * choices, a number in [0, 1) at each call.
 */
export function playDay(sea: SeaDay, strategy: Strategy, start: string, random: () => number = Math.random): CaptainDay {
  const ship: Ship = { port: start, coins: STARTING_COINS, hold: {} }
  const legs = strategy === 'greedy' ? playGreedy(sea, ship) : playRandom(sea, ship, random)
  return { strategy, start, legs, score: ship.coins }
}

/** A voyage that earns the most on a sea at normal stock, for a captain with the day's starting coins. */
export interface BestRoute {
  from: string
  to: string
  cargo: Partial<Record<GoodId, number>>
  profit: number
}

/** The routes of a day, best first: every port to every port it may sail to, with the best cargo. */
export function dayRoutes(sea: SeaDay): BestRoute[] {
  const routes: BestRoute[] = []
  for (const from of sea.ports.keys()) {
    for (const to of sea.destinations(from)) {
      const plan = bestCargo(sea, from, to, STARTING_COINS)
      routes.push({ from, to, cargo: plan.cargo, profit: plan.profit })
    }
  }
  return routes.sort((a, b) => b.profit - a.profit)
}

/** The lowest, the quartiles, the median, the highest and the mean of some scores. */
export interface Spread {
  min: number
  p25: number
  median: number
  p75: number
  max: number
  mean: number
}

export function spreadOf(values: readonly number[]): Spread {
  const sorted = [...values].sort((a, b) => a - b)
  const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))] ?? 0
  const mean = sorted.reduce((sum, value) => sum + value, 0) / (sorted.length || 1)
  return { min: sorted[0] ?? 0, p25: at(0.25), median: at(0.5), p75: at(0.75), max: sorted.at(-1) ?? 0, mean: Math.round(mean * 10) / 10 }
}

export interface SimulationOptions {
  seed: Buffer
  ports: readonly SimulatedPort[]
  /** The days to play, as `YYYY-MM-DD`. */
  days: readonly string[]
  /** How many random captains start the day at each port. */
  randomCaptains?: number
}

/** What one day of the simulation found. */
export interface SimulatedDay {
  day: string
  event: SeaEvent | null
  best: BestRoute
  /** The best route from another port to another port than the best one's: the next choice a captain has. */
  runnerUp: BestRoute | null
  greedy: CaptainDay[]
  random: CaptainDay[]
}

/** How often a route was the best of the day. */
export interface RouteCount {
  route: string
  days: number
}

export interface SimulationReport {
  days: SimulatedDay[]
  greedy: Spread
  random: Spread
  /** Routes by the days they were the best, most first. */
  bestRoutes: RouteCount[]
  /** The share of days the most frequent best route was the best. */
  topRouteShare: number
  /** The share of days the runner-up earned at least 90 % of the best route. */
  closeRunnerUpShare: number
  /** The share of festival days whose best route sails to the festival. */
  festivalRouteShare: number
}

/** The name of a route, from one port to another. */
export function routeName(route: { from: string, to: string }): string {
  return `${route.from} → ${route.to}`
}

/**
 * Plays every day of `options.days`: from each port, a greedy captain and
 * some random ones, each alone on the day's sea at normal stock. The same
 * seed and days give the same report.
 */
export function simulate(options: SimulationOptions): SimulationReport {
  const randomCaptains = options.randomCaptains ?? 5
  const days: SimulatedDay[] = []
  for (const day of options.days) {
    const sea = new SeaDay(options.seed, day, options.ports)
    const routes = dayRoutes(sea)
    const best = routes[0]!
    const runnerUp = routes.find(route => route.from !== best.from && route.to !== best.to) ?? null
    const greedy: CaptainDay[] = []
    const random: CaptainDay[] = []
    for (const start of sea.ports.keys()) {
      greedy.push(playDay(sea.fresh(), 'greedy', start))
      for (let captain = 0; captain < randomCaptains; captain++) {
        let draw = 0
        random.push(playDay(sea.fresh(), 'random', start, () => seaRandom(options.seed, day, 'simulation', start, String(captain), String(draw++))))
      }
    }
    days.push({ day, event: sea.event, best, runnerUp, greedy, random })
  }

  const counts = new Map<string, number>()
  for (const { best } of days)
    counts.set(routeName(best), (counts.get(routeName(best)) ?? 0) + 1)
  const festivals = days.filter(day => day.event?.kind === 'festival')
  const bestRoutes = [...counts].map(([route, count]) => ({ route, days: count })).sort((a, b) => b.days - a.days || a.route.localeCompare(b.route))

  return {
    days,
    greedy: spreadOf(days.flatMap(day => day.greedy.map(captain => captain.score))),
    random: spreadOf(days.flatMap(day => day.random.map(captain => captain.score))),
    bestRoutes,
    topRouteShare: (bestRoutes[0]?.days ?? 0) / (days.length || 1),
    closeRunnerUpShare: days.filter(day => day.runnerUp && day.runnerUp.profit >= 0.9 * day.best.profit).length / (days.length || 1),
    festivalRouteShare: festivals.filter(day => day.best.to === day.event!.port).length / (festivals.length || 1),
  }
}

/** `count` days in a row from `first`, as `YYYY-MM-DD`. */
export function daysFrom(first: string, count: number): string[] {
  const start = Date.parse(`${first}T00:00:00Z`)
  if (Number.isNaN(start))
    throw new Error(`[simulation] not a day: ${first}`)
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86_400_000).toISOString().slice(0, 10))
}

/** A check the report must pass for the day's numbers to be tuned well. */
export interface SimulationCheck {
  name: string
  pass: boolean
  detail: string
}

/**
 * Greedy captains beat random ones, no one route is the best on most days,
 * and a festival, which the chart names, is not where the best route sails
 * on most of its days.
 */
export function checkReport(report: SimulationReport): SimulationCheck[] {
  const top = report.bestRoutes[0]
  return [
    {
      name: 'greedy captains beat random ones',
      pass: report.greedy.median > report.random.p75,
      detail: `greedy median ${report.greedy.median}, random 75th percentile ${report.random.p75}`,
    },
    {
      name: 'no one route is the best on most days',
      pass: report.topRouteShare < 0.5,
      detail: `${top?.route ?? 'no route'} on ${Math.round(report.topRouteShare * 100)} % of days`,
    },
    {
      name: 'the festival is not the obvious destination',
      pass: report.festivalRouteShare < 0.5,
      detail: `the best route sails to the festival on ${Math.round(report.festivalRouteShare * 100)} % of festival days`,
    },
  ]
}
