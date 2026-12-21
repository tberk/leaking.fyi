import { describe, expect, it } from 'vitest'
import { isBlockaded } from '../../shared/utils/market'
import { seededPorts } from '../../server/data/sea'
import type { DayGood, EconomyPort } from '../../server/utils/economy'
import {
  BASE_PRICES,
  buyPrice,
  dayEvent,
  dayMarket,
  FESTIVAL_MARKUP,
  GOOD_IDS,
  harbourFeeOn,
  NORMAL_STOCK,
  normalStock,
  normalStockOf,
  parseSeaEvent,
  parseSeedDay,
  PRICE_BANDS,
  quoteTrade,
  restock,
  seaRandom,
  sellPrice,
  tradeTotals,
  UNCHARTERED_STOCK_SHARE,
} from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'

const seed = deriveSeaKey('a-secret-of-the-sea-for-the-economy-tests', 'day-seed')
const day = '2026-12-14'
const ports = seededPorts.map(port => port.id)
const saltwick: EconomyPort = { id: 'saltwick', produces: ['salt', 'fish'], wants: ['timber', 'tea'], charter: true }

describe('the seeded ports', () => {
  it('produce and want every good at two ports each on the sea\'s subdomains, and never want what they produce', () => {
    expect(seededPorts).toHaveLength(8)
    // The far island and the port in the capital's bay were added to the six.
    const subdomainPorts = seededPorts.filter(port => port.id !== 'farisle' && port.id !== 'calmcove')
    expect(subdomainPorts).toHaveLength(6)
    for (const good of GOOD_IDS) {
      expect(subdomainPorts.filter(port => port.public.produces.includes(good)), `${good} produced`).toHaveLength(2)
      expect(subdomainPorts.filter(port => port.private.wants.includes(good)), `${good} wanted`).toHaveLength(2)
    }
    for (const port of seededPorts) {
      expect(port.public.produces).toHaveLength(2)
      expect(port.private.wants).toHaveLength(2)
      expect(port.private.wants.filter(good => port.public.produces.includes(good))).toEqual([])
    }
  })

  it('produce, and want, a pair of goods no other seeded port does', () => {
    const pairs = (goods: (port: typeof seededPorts[number]) => string[]) => seededPorts.map(port => [...goods(port)].sort().join('+'))
    expect(new Set(pairs(port => port.public.produces)).size).toBe(seededPorts.length)
    expect(new Set(pairs(port => port.private.wants)).size).toBe(seededPorts.length)
  })

  it('have ids, names, flags, places and canaries of their own', () => {
    for (const key of ['id', 'canary'] as const)
      expect(new Set(seededPorts.map(port => key === 'id' ? port.id : port.private.canary)).size).toBe(seededPorts.length)
    expect(new Set(seededPorts.map(port => port.public.flag)).size).toBe(seededPorts.length)
    for (const port of seededPorts) {
      expect(port.public.flag).toMatch(/^#[\da-f]{6}$/)
      expect(port.public.chart.x).toBeGreaterThan(80)
      expect(port.public.chart.x).toBeLessThan(920)
      expect(port.public.chart.y).toBeGreaterThan(60)
      expect(port.public.chart.y).toBeLessThan(540)
    }
  })
})

describe('seaRandom', () => {
  it('draws the same number from the same seed and labels, and another from others', () => {
    const value = seaRandom(seed, day, 'saltwick', 'salt')
    expect(value).toBeGreaterThanOrEqual(0)
    expect(value).toBeLessThan(1)
    expect(seaRandom(seed, day, 'saltwick', 'salt')).toBe(value)
    expect(seaRandom(seed, '2026-12-15', 'saltwick', 'salt')).not.toBe(value)
    expect(seaRandom(seed, day, 'saltwick', 'fish')).not.toBe(value)
    expect(seaRandom(deriveSeaKey('another-secret-of-the-sea-for-the-tests', 'day-seed'), day, 'saltwick', 'salt')).not.toBe(value)
  })

  it('spreads its numbers over the whole range', () => {
    const values = Array.from({ length: 2000 }, (_, i) => seaRandom(seed, String(i)))
    const buckets = [0, 0, 0, 0]
    for (const value of values)
      buckets[Math.floor(value * 4)]!++
    for (const count of buckets)
      expect(count).toBeGreaterThan(400)
  })
})

describe('dayEvent', () => {
  it('draws one event a day, the same for every caller', () => {
    const event = dayEvent(seed, day, ports)!
    expect(ports).toContain(event.port)
    expect(['festival', 'storm', 'blockade']).toContain(event.kind)
    expect(dayEvent(seed, day, ports)).toEqual(event)
  })

  it('moves between ports and kinds from day to day', () => {
    const events = Array.from({ length: 120 }, (_, i) => dayEvent(seed, `day-${i}`, ports)!)
    expect(new Set(events.map(event => event.port))).toEqual(new Set(ports))
    expect(new Set(events.map(event => event.kind))).toEqual(new Set(['festival', 'storm', 'blockade']))
  })

  it('has none on a sea without ports', () => {
    expect(dayEvent(seed, day, [])).toBeNull()
  })
})

describe('parseSeaEvent', () => {
  it('leaves the event to the seed when unset', () => {
    expect(parseSeaEvent('', ports)).toBeUndefined()
    expect(parseSeaEvent(undefined, ports)).toBeUndefined()
  })

  it('pins an event, or none', () => {
    expect(parseSeaEvent('storm:tidemoor', ports)).toEqual({ kind: 'storm', port: 'tidemoor' })
    expect(parseSeaEvent(' none ', ports)).toBeNull()
  })

  it('refuses a kind or a port that does not exist', () => {
    for (const value of ['flood:tidemoor', 'storm:atlantis', 'storm', 'storm:tidemoor:x'])
      expect(() => parseSeaEvent(value, ports), value).toThrow(/NUXT_SEA_EVENT/)
  })
})

describe('parseSeedDay', () => {
  it('leaves each day to its own date when unset', () => {
    expect(parseSeedDay('')).toBeUndefined()
    expect(parseSeedDay(' ')).toBeUndefined()
    expect(parseSeedDay(undefined)).toBeUndefined()
  })

  it('pins a date', () => {
    expect(parseSeedDay('2026-01-01')).toBe('2026-01-01')
    expect(parseSeedDay(' 2028-02-29 ')).toBe('2028-02-29')
  })

  it('refuses anything that is not a date as YYYY-MM-DD', () => {
    for (const value of ['2026-1-1', '2026-02-30', '2027-02-29', '2026-13-01', '01/01/2026', '2026-01-01T00:00:00Z', 'today', '1'])
      expect(() => parseSeedDay(value), value).toThrow(/NUXT_SEA_SEED_DAY/)
  })
})

describe('dayMarket', () => {
  it('prices produced goods low, wanted goods high and the others near their base, by the day', () => {
    for (let i = 0; i < 30; i++) {
      const market = dayMarket(seed, `day-${i}`, saltwick, null)
      for (const good of GOOD_IDS) {
        const entry = market[good]
        const role = saltwick.produces.includes(good) ? 'produced' : saltwick.wants.includes(good) ? 'wanted' : 'other'
        expect(entry.role).toBe(role)
        expect(entry.normalStock).toBe(NORMAL_STOCK[role])
        const [low, high] = PRICE_BANDS[role]
        expect(entry.price).toBeGreaterThanOrEqual(BASE_PRICES[good] * low - 0.01)
        expect(entry.price).toBeLessThanOrEqual(BASE_PRICES[good] * high + 0.01)
      }
    }
  })

  it('gives the same table for the same seed, port and day', () => {
    expect(dayMarket(seed, day, saltwick, null)).toEqual(dayMarket(seed, day, saltwick, null))
    expect(dayMarket(seed, day, saltwick, null)).not.toEqual(dayMarket(seed, '2026-12-15', saltwick, null))
  })

  it('makes wanted goods dearer still on the day of the port\'s festival, and nothing else', () => {
    const plain = dayMarket(seed, day, saltwick, null)
    const festival = dayMarket(seed, day, saltwick, { kind: 'festival', port: 'saltwick' })
    for (const good of GOOD_IDS) {
      const expected = plain[good].role === 'wanted' ? plain[good].price * FESTIVAL_MARKUP : plain[good].price
      expect(festival[good].price).toBeCloseTo(expected, 1)
    }
    expect(dayMarket(seed, day, saltwick, { kind: 'festival', port: 'gullhaven' })).toEqual(plain)
    expect(dayMarket(seed, day, saltwick, { kind: 'storm', port: 'saltwick' })).toEqual(plain)
  })

  it('starts the day at normal stock', () => {
    const stock = normalStock(dayMarket(seed, day, saltwick, null))
    expect(stock).toEqual({ salt: 80, fish: 80, timber: 20, tea: 20, wool: 40, iron: 40 })
  })

  it('starts a port without the charter at half the normal stock, at the same prices', () => {
    const chartered = dayMarket(seed, day, saltwick, null)
    const founded = dayMarket(seed, day, { ...saltwick, charter: false }, null)
    expect(normalStock(founded)).toEqual({ salt: 40, fish: 40, timber: 10, tea: 10, wool: 20, iron: 20 })
    for (const good of GOOD_IDS) {
      expect(founded[good].price).toBe(chartered[good].price)
      expect(founded[good].role).toBe(chartered[good].role)
    }
    // Each unit moves the price as far in both, but the smaller market runs out sooner.
    const buy = (market: typeof founded, units: number) => tradeTotals(market.salt, market.salt.normalStock, 'buy', units)
    expect(buy(founded, 10)).toEqual(buy(chartered, 10))
    expect(buy(founded, 60)).toHaveLength(40)
    expect(buy(chartered, 60)).toHaveLength(60)
    expect(normalStockOf('produced', false)).toBe(NORMAL_STOCK.produced * UNCHARTERED_STOCK_SHARE)
  })
})

describe('prices', () => {
  const good: DayGood = { role: 'other', price: 10, normalStock: 40 }

  it('quotes the day price at normal stock, and less to a seller', () => {
    expect(buyPrice(good, 40)).toBe(10)
    expect(sellPrice(good, 40)).toBe(7)
  })

  it('gets dearer as the stock runs down, and cheaper as it fills, within limits', () => {
    expect(buyPrice(good, 30)).toBe(13)
    expect(buyPrice(good, 50)).toBe(7)
    expect(buyPrice(good, 0)).toBe(22)
    expect(buyPrice(good, 500)).toBe(3)
    expect(buyPrice({ ...good, price: 1 }, 500)).toBe(1)
    expect(sellPrice({ ...good, price: 1 }, 500)).toBe(1)
  })

  it('never lets a captain buy a unit and sell it back at a profit', () => {
    for (const price of [0.6, 1, 4.37, 9.99, 18, 32.4]) {
      for (const normal of [20, 40, 80]) {
        const entry: DayGood = { role: 'other', price, normalStock: normal }
        for (let stock = 1; stock <= 400; stock++)
          expect(sellPrice(entry, stock - 1), `${price} at ${stock}`).toBeLessThanOrEqual(buyPrice(entry, stock))
      }
    }
  })

  it('adds up a trade unit by unit, each moving the stock', () => {
    const dear: DayGood = { role: 'wanted', price: 100, normalStock: 40 }
    expect(tradeTotals(dear, 40, 'buy', 3)).toEqual([100, 203, 309])
    expect(tradeTotals(dear, 40, 'sell', 3)).toEqual([75, 148, 218])
    expect(tradeTotals(good, 2, 'buy', 5)).toEqual([21, 43])
    expect(tradeTotals(good, 40, 'sell', 0)).toEqual([])
  })

  it('quotes a trade and the stock after it, or nothing when the stock runs out', () => {
    expect(quoteTrade(good, 40, 'buy', 3)).toEqual({ total: 31, stock: 37 })
    expect(quoteTrade(good, 40, 'sell', 3)).toEqual({ total: 21, stock: 43 })
    expect(quoteTrade(good, 2, 'buy', 3)).toBeNull()
  })
})

describe('restock', () => {
  it('closes a third of the gap to normal, at least a unit, from either side', () => {
    expect(restock(10, 40)).toBe(20)
    expect(restock(70, 40)).toBe(60)
    expect(restock(39, 40)).toBe(40)
    expect(restock(41, 40)).toBe(40)
    expect(restock(40, 40)).toBe(40)
  })

  it('reaches normal stock without passing it', () => {
    let stock = 0
    for (let i = 0; i < 20; i++) {
      const next = restock(stock, 80)
      expect(next).toBeLessThanOrEqual(80)
      expect(next).toBeGreaterThanOrEqual(stock)
      stock = next
    }
    expect(stock).toBe(80)
  })
})

describe('events', () => {
  it('doubles the harbour fee of the port under a storm only', () => {
    expect(harbourFeeOn(6, 'gullhaven', { kind: 'storm', port: 'gullhaven' })).toBe(12)
    expect(harbourFeeOn(6, 'gullhaven', { kind: 'storm', port: 'tidemoor' })).toBe(6)
    expect(harbourFeeOn(6, 'gullhaven', { kind: 'festival', port: 'gullhaven' })).toBe(6)
    expect(harbourFeeOn(6, 'gullhaven', null)).toBe(6)
  })

  it('blockades the port of a blockade only', () => {
    expect(isBlockaded('foamwell', { kind: 'blockade', port: 'foamwell' })).toBe(true)
    expect(isBlockaded('foamwell', { kind: 'blockade', port: 'kelpford' })).toBe(false)
    expect(isBlockaded('foamwell', { kind: 'storm', port: 'foamwell' })).toBe(false)
    expect(isBlockaded('foamwell', null)).toBe(false)
  })
})
