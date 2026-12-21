import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { buyPrice, dayEvent, dayMarket, GOOD_IDS, harbourFeeOn, normalStock, sellPrice } from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import { HOLD_SIZE, STARTING_COINS, VOYAGES_PER_DAY } from '../../shared/utils/captains'
import type { CaptainDay, SimulatedPort, SimulationReport } from '../../scripts/simulation'
import { bestCargo, checkReport, dayRoutes, daysFrom, playDay, SeaDay, simulate, spreadOf } from '../../scripts/simulation'

const seed = deriveSeaKey('a-secret-of-the-sea-for-the-simulation-tests', 'day-seed')
const day = '2027-03-14'
const ports: SimulatedPort[] = seededPorts.map(port => ({ id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter, harbourFee: port.private.harbourFee }))
const ids = ports.map(port => port.id)

/** A sequence of draws in [0, 1), the same each time. */
function draws(): () => number {
  let i = 0
  return () => ((i++ * 0.618034) % 1)
}

/** Replays a captain's day trade by trade, and checks it keeps to the rules of the server. */
function expectLawful(sea: SeaDay, captain: CaptainDay) {
  expect(captain.legs.length).toBeLessThanOrEqual(VOYAGES_PER_DAY)
  let coins = STARTING_COINS
  let port = captain.start
  for (const leg of captain.legs) {
    expect(leg.from).toBe(port)
    expect(sea.destinations(leg.from)).toContain(leg.to)
    const units = leg.bought.reduce((sum, trade) => sum + trade.units, 0)
    const spent = leg.bought.reduce((sum, trade) => sum + trade.total, 0)
    expect(units).toBeLessThanOrEqual(HOLD_SIZE)
    expect(spent).toBeLessThanOrEqual(coins)
    expect(leg.fee).toBe(Math.min(sea.fee(leg.to), coins - spent))
    expect(leg.sold.map(trade => [trade.good, trade.units])).toEqual(leg.bought.map(trade => [trade.good, trade.units]))
    const earned = leg.sold.reduce((sum, trade) => sum + trade.total, 0)
    expect(leg.profit).toBe(earned - spent - leg.fee)
    coins += leg.profit
    expect(coins).toBeGreaterThanOrEqual(0)
    port = leg.to
  }
  expect(captain.score).toBe(coins)
}

describe('a day of the sea', () => {
  it('has the prices, stock, event and fees of the economy', () => {
    const sea = new SeaDay(seed, day, ports)
    expect(sea.event).toEqual(dayEvent(seed, day, ids))
    for (const port of ports) {
      const market = dayMarket(seed, day, port, sea.event)
      expect(sea.markets.get(port.id)).toEqual(market)
      expect(sea.stock.get(port.id)).toEqual(normalStock(market))
      expect(sea.fee(port.id)).toBe(harbourFeeOn(port.harbourFee, port.id, sea.event))
      for (const good of GOOD_IDS) {
        expect(sea.nextBuy(port.id, good)).toBe(buyPrice(market[good], market[good].normalStock))
        expect(sea.nextSell(port.id, good)).toBe(sellPrice(market[good], market[good].normalStock))
      }
    }
  })

  it('moves a port\'s stock with every trade, as the server does, and refuses to sell more than it holds', () => {
    const sea = new SeaDay(seed, day, ports, null)
    const before = sea.stock.get('saltwick')!.salt
    const nextFive = sea.nextBuy('saltwick', 'salt', 5)
    expect(sea.trade('saltwick', 'salt', 'buy', 5)!.units).toBe(5)
    expect(sea.stock.get('saltwick')!.salt).toBe(before - 5)
    expect(sea.nextBuy('saltwick', 'salt')).toBe(nextFive)
    expect(sea.trade('saltwick', 'salt', 'buy', before)).toBeNull()
    sea.trade('saltwick', 'salt', 'sell', 5)
    expect(sea.stock.get('saltwick')!.salt).toBe(before)
  })

  it('never lets a ship sail where it lies, or to a blockaded port', () => {
    const sea = new SeaDay(seed, day, ports, { kind: 'blockade', port: 'tidemoor' })
    expect(sea.destinations('saltwick')).toEqual(ids.filter(id => id !== 'saltwick' && id !== 'tidemoor'))
    expect(sea.destinations('tidemoor')).toEqual(ids.filter(id => id !== 'tidemoor'))
  })

  it('doubles the fee of a port in a storm', () => {
    const sea = new SeaDay(seed, day, ports, { kind: 'storm', port: 'gullhaven' })
    expect(sea.fee('gullhaven')).toBe(2 * ports.find(port => port.id === 'gullhaven')!.harbourFee)
  })

  it('copies itself back to normal stock with independent stock and frozen shared markets', () => {
    const sea = new SeaDay(seed, day, ports)
    const normal = normalStock(sea.markets.get('kelpford')!)
    sea.trade('kelpford', 'fish', 'buy', 10)
    const fresh = sea.fresh()
    expect(fresh.event).toEqual(sea.event)
    expect(fresh.stock.get('kelpford')).toEqual(normal)

    fresh.trade('kelpford', 'fish', 'buy', 3)
    expect(fresh.stock.get('kelpford')!.fish).toBe(normal.fish - 3)
    expect(sea.stock.get('kelpford')!.fish).toBe(normal.fish - 10)

    const market = fresh.markets.get('kelpford')!
    expect(Object.isFrozen(market)).toBe(true)
    expect(Object.isFrozen(market.fish)).toBe(true)
    expect(() => {
      (market.fish as { price: number }).price = 999
    }).toThrow(TypeError)
  })
})

describe('the best cargo', () => {
  const sea = new SeaDay(seed, day, ports, null)

  it('fills the hold with goods that each earn something, within the coins', () => {
    const plan = bestCargo(sea, 'saltwick', 'gullhaven', 1000)
    const units = Object.values(plan.cargo).reduce((sum, n) => sum + (n ?? 0), 0)
    expect(units).toBeLessThanOrEqual(HOLD_SIZE)
    expect(plan.profit).toBeGreaterThan(0)
    const small = bestCargo(sea, 'saltwick', 'gullhaven', 20)
    let spent = 0
    for (const good of GOOD_IDS) {
      for (let i = 0; i < (small.cargo[good] ?? 0); i++)
        spent += sea.nextBuy('saltwick', good, i)!
    }
    expect(spent).toBeLessThanOrEqual(20)
  })

  it('carries nothing between ports where nothing earns, and loses the fee', () => {
    const plan = bestCargo(sea, 'saltwick', 'gullhaven', 0)
    expect(plan.cargo).toEqual({})
    expect(plan.profit).toBe(-sea.fee('gullhaven'))
  })

  it('ranks the routes of a day, best first, every port to every other', () => {
    const routes = dayRoutes(sea)
    expect(routes).toHaveLength(ids.length * (ids.length - 1))
    expect(routes.map(route => route.profit)).toEqual(routes.map(route => route.profit).sort((a, b) => b - a))
  })
})

describe('captains', () => {
  it('play a greedy day by the rules, and earn on every voyage', () => {
    for (const start of ids) {
      const sea = new SeaDay(seed, day, ports)
      const captain = playDay(sea, 'greedy', start)
      expectLawful(sea.fresh(), captain)
      expect(captain.legs.length).toBeGreaterThan(0)
      for (const leg of captain.legs)
        expect(leg.profit).toBeGreaterThan(0)
    }
  })

  it('play a random day by the rules, sailing every voyage', () => {
    for (const start of ids) {
      const sea = new SeaDay(seed, day, ports)
      const captain = playDay(sea, 'random', start, draws())
      expectLawful(sea.fresh(), captain)
      expect(captain.legs).toHaveLength(VOYAGES_PER_DAY)
    }
  })

  it('play the same day the same way', () => {
    const play = () => playDay(new SeaDay(seed, day, ports), 'random', 'foamwell', draws())
    expect(play()).toEqual(play())
  })
})

describe('the report', () => {
  const report = simulate({ seed, ports, days: daysFrom('2027-01-01', 20), randomCaptains: 2 })

  it('plays every day with a greedy captain and some random ones from each port', () => {
    expect(report.days).toHaveLength(20)
    for (const simulated of report.days) {
      expect(simulated.greedy.map(captain => captain.start)).toEqual(ids)
      expect(simulated.random).toHaveLength(2 * ids.length)
      expect(simulated.best).toEqual(dayRoutes(new SeaDay(seed, simulated.day, ports))[0])
    }
    expect(report.bestRoutes.reduce((sum, route) => sum + route.days, 0)).toBe(20)
  })

  it('is the same for the same seed and days, and another for another seed', () => {
    expect(simulate({ seed, ports, days: daysFrom('2027-01-01', 20), randomCaptains: 2 })).toEqual(report)
    const other = deriveSeaKey('another-secret-of-the-sea-for-the-simulation', 'day-seed')
    expect(simulate({ seed: other, ports, days: daysFrom('2027-01-01', 20), randomCaptains: 2 })).not.toEqual(report)
  })

  it('fails a check when random captains keep up, one route wins most days, or the festival is the obvious destination', () => {
    expect(checkReport(report).every(check => check.pass)).toBe(true)
    const bad: SimulationReport = {
      ...report,
      random: { ...report.random, p75: report.greedy.median },
      topRouteShare: 0.5,
      festivalRouteShare: 0.5,
    }
    expect(checkReport(bad).map(check => check.pass)).toEqual([false, false, false])
  })
})

describe('helpers', () => {
  it('lists days in a row, across months and years', () => {
    expect(daysFrom('2027-12-30', 3)).toEqual(['2027-12-30', '2027-12-31', '2028-01-01'])
    expect(() => daysFrom('not a day', 1)).toThrow()
  })

  it('spreads scores into quartiles and a mean', () => {
    expect(spreadOf([4, 1, 3, 2])).toEqual({ min: 1, p25: 2, median: 3, p75: 4, max: 4, mean: 2.5 })
    expect(spreadOf([])).toEqual({ min: 0, p25: 0, median: 0, p75: 0, max: 0, mean: 0 })
  })
})
