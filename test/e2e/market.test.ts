import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { buyPrice, dayMarket, sellPrice } from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import type { MarketResponse, TodayResponse, TradeResponse, TradeSide } from '../../shared/types/market'
import type { GoodId } from '../../shared/utils/goods'
import { fetchWithHost } from '../utils'
import { captainAt, hostOf, html, json, requestTicket, signOn, voyage } from './sea'
import { setupApp, TEST_SEA_SECRET, TEST_SEED_DAY } from './setup'
import { translator } from '../i18n'

const saltwick = hostOf('saltwick')
const gullhaven = hostOf('gullhaven')
const tidemoor = hostOf('tidemoor')
const today = () => new Date().toISOString().slice(0, 10)

function statuses(report: HostLeakReport) {
  return Object.fromEntries(report.checks.map(check => [check.id, check.status]))
}

async function marketAt(host: string, cookie: string | null) {
  const res = await fetchWithHost('/api/market', host, cookie ? { cookie } : {})
  return { res, body: JSON.parse(res.body) as MarketResponse & { data?: unknown } }
}

async function openMarket(host: string, cookie: string): Promise<MarketResponse> {
  const { res, body } = await marketAt(host, cookie)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return body
}

function postTrade(host: string, cookie: string, body: unknown, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/market/trade', host, { ...json, cookie, ...headers }, { method: 'POST', body: JSON.stringify(body) })
}

/** What the market quotes for trading `units` of `good`. */
function quote(market: MarketResponse, good: GoodId, side: TradeSide, units: number): number {
  const entry = market.goods.find(item => item.good === good)!
  const total = (side === 'buy' ? entry.buyTotals : entry.sellTotals)[units - 1]
  expect(total, `${side} ${units} ${good}`).toBeDefined()
  return total!
}

/** Trades at the price the market quotes now, and returns the answer. */
async function trade(host: string, cookie: string, good: GoodId, side: TradeSide, units: number): Promise<TradeResponse> {
  const total = quote(await openMarket(host, cookie), good, side, units)
  const res = await postTrade(host, cookie, { good, side, units, total })
  expect(res.status).toBe(201)
  return JSON.parse(res.body) as TradeResponse
}

describe('the market', async () => {
  await setupApp({ runtimeConfig: { seaEvent: 'storm:gullhaven' } })

  it('tells every host today\'s event and its port, in the chart and quay too', async () => {
    for (const host of ['leaking.fyi', saltwick, gullhaven]) {
      const res = await fetchWithHost('/api/today', host)
      expect(JSON.parse(res.body) as TodayResponse).toEqual({ day: today(), event: { kind: 'storm', port: 'gullhaven', name: 'Gullhaven' } })
    }
    // Each in its own language: Tidemoor speaks French.
    expect((await fetchWithHost('/', 'leaking.fyi', html)).body).toContain('a storm over Gullhaven')
    expect((await fetchWithHost('/', tidemoor, html)).body).toContain(translator('fr')('events.storm.inText', { port: 'Gullhaven' }))
  })

  it('tells a stranger nothing: no prices, no stock, no fee, no ledger', async () => {
    const { res, body } = await marketAt(saltwick, null)
    expect(res.status).toBe(401)
    expect(body).not.toHaveProperty('goods')

    const page = await fetchWithHost('/market', saltwick, html)
    expect(page.status).toBe(200)
    expect(page.headers['cache-control']).toBe('no-store')
    expect(page.body).toContain('data-reason="no-captain"')
    expect(page.body).toContain('The market answers only a ship docked here')
    expect(page.body).not.toContain('data-market-board')
  })

  it('has no market on the apex', async () => {
    expect((await fetchWithHost('/api/market', 'leaking.fyi')).status).toBe(404)
    expect((await fetchWithHost('/market', 'leaking.fyi', html)).status).toBe(404)
    expect((await fetchWithHost('/api/market/trade', 'leaking.fyi', json, { method: 'POST', body: '{}' })).status).toBe(404)
  })

  it('tells a ship docked here the day\'s prices, stock and fee, rendered on the server', async () => {
    const cookie = await signOn(saltwick)
    const market = await openMarket(saltwick, cookie)
    expect(market).toMatchObject({ port: 'saltwick', day: today(), fee: 4, event: { kind: 'storm', port: 'gullhaven' }, ledger: [] })
    expect(market.captain).toMatchObject({ coins: 100, hold: {}, port: 'saltwick' })
    expect(market.goods.map(good => good.good)).toEqual(['salt', 'fish', 'timber', 'wool', 'tea', 'iron'])

    const salt = market.goods.find(good => good.good === 'salt')!
    const tea = market.goods.find(good => good.good === 'tea')!
    // Saltwick produces salt, cheap and plenty, and wants tea, dear and scarce.
    expect(salt).toMatchObject({ stock: 80, aboard: 0, sellTotals: [] })
    expect(salt.buy).toBeLessThanOrEqual(6)
    expect(tea.stock).toBe(20)
    expect(tea.buy).toBeGreaterThanOrEqual(25)
    expect(salt.buyTotals).toHaveLength(20)
    expect(salt.buyTotals[0]).toBe(salt.buy)
    expect(salt.sell).toBeLessThan(salt.buy!)

    const page = await fetchWithHost('/market', saltwick, { ...html, cookie })
    expect(page.status).toBe(200)
    expect(page.headers['cache-control']).toBe('no-store')
    expect(page.body).toContain('data-market-board')
    expect(page.body).toContain(`Buy for ${salt.buy}`)
    for (const port of seededPorts)
      expect(page.body).not.toContain(port.private.canary)
  })

  it('buys cheap in one port and sells dear in another, for a profit', async () => {
    const atSaltwick = await signOn(saltwick)
    const bought = await trade(saltwick, atSaltwick, 'salt', 'buy', 10)
    expect(bought.trade).toMatchObject({ port: 'saltwick', good: 'salt', side: 'buy', units: 10 })
    expect(bought.market.captain).toMatchObject({ coins: 100 - bought.trade.total, hold: { salt: 10 } })
    const salt = bought.market.goods.find(good => good.good === 'salt')!
    expect(salt).toMatchObject({ stock: 70, aboard: 10 })
    expect(bought.market.ledger[0]).toEqual(bought.trade)

    // Gullhaven wants salt. A storm is over it, so docking costs twice its fee.
    const atGullhaven = await voyage(atSaltwick, 'saltwick', 'gullhaven')
    const coinsAtSea = 100 - bought.trade.total - 12
    expect(await captainAt(gullhaven, atGullhaven)).toMatchObject({ coins: coinsAtSea, port: 'gullhaven' })

    // The market left behind closes to the ship, and says where it lies.
    const left = await marketAt(saltwick, atSaltwick)
    expect(left.res.status).toBe(403)
    expect(left.body.data).toEqual({ market: 'elsewhere', port: 'gullhaven' })
    const refused = await postTrade(saltwick, atSaltwick, { good: 'salt', side: 'sell', units: 1, total: 0 })
    expect(refused.status).toBe(403)
    expect(JSON.parse(refused.body)).not.toHaveProperty('data')
    const leftPage = await fetchWithHost('/market', saltwick, { ...html, cookie: atSaltwick })
    expect(leftPage.body).toContain('Your ship lies at Gullhaven')
    expect(leftPage.body).not.toContain('data-market-board')

    const there = await openMarket(gullhaven, atGullhaven)
    expect(there.fee).toBe(12)
    const sold = await trade(gullhaven, atGullhaven, 'salt', 'sell', 10)
    expect(sold.trade).toMatchObject({ port: 'gullhaven', side: 'sell', units: 10 })
    expect(sold.market.captain.hold).toEqual({})
    expect(sold.market.captain.coins).toBe(coinsAtSea + sold.trade.total)
    expect(sold.market.captain.coins).toBeGreaterThan(100)

    // Each port's ledger holds its own trades only.
    expect(sold.market.ledger.every(entry => entry.port === 'gullhaven')).toBe(true)
    const ownLedger = (await openMarket(saltwick, await signOn(saltwick))).ledger
    expect(ownLedger.length).toBeGreaterThan(0)
    expect(ownLedger.every(entry => entry.port === 'saltwick')).toBe(true)
  })

  it('moves the price with every unit, and refuses a trade at a price that moved', async () => {
    const first = await signOn(saltwick)
    const second = await signOn(saltwick)
    const market = await openMarket(saltwick, second)
    const stale = quote(market, 'fish', 'buy', 5)

    const bought = await trade(saltwick, first, 'fish', 'buy', 10)
    const fish = bought.market.goods.find(good => good.good === 'fish')!
    expect(fish.buy).toBeGreaterThan(market.goods.find(good => good.good === 'fish')!.buy!)

    const res = await postTrade(saltwick, second, { good: 'fish', side: 'buy', units: 5, total: stale })
    expect(res.status).toBe(409)
    expect(await captainAt(saltwick, second)).toMatchObject({ coins: 100, hold: {} })
    expect((await openMarket(saltwick, second)).goods.find(good => good.good === 'fish')!.stock).toBe(fish.stock)
  })

  it('refuses what the coins, the hold or the body do not allow', async () => {
    const cookie = await signOn(saltwick)
    const market = await openMarket(saltwick, cookie)

    // Four units of tea cost more than a day's coins.
    let res = await postTrade(saltwick, cookie, { good: 'tea', side: 'buy', units: 4, total: quote(market, 'tea', 'buy', 4) })
    expect(res.status).toBe(422)
    res = await postTrade(saltwick, cookie, { good: 'salt', side: 'sell', units: 1, total: market.goods[0]!.sell })
    expect(res.status).toBe(422)

    for (const body of [
      { good: 'gold', side: 'buy', units: 1, total: 1 },
      { good: 'salt', side: 'steal', units: 1, total: 1 },
      { good: 'salt', side: 'buy', units: 0, total: 0 },
      { good: 'salt', side: 'buy', units: 21, total: 1 },
      { good: 'salt', side: 'buy', units: 1.5, total: 1 },
      { good: 'salt', side: 'buy', units: 1, total: -1 },
      { good: 'toString', side: 'buy', units: 1, total: 1 },
    ])
      expect((await postTrade(saltwick, cookie, body)).status, JSON.stringify(body)).toBe(400)

    expect(await captainAt(saltwick, cookie)).toMatchObject({ coins: 100, hold: {} })
  })

  it('refuses a trade without a captain, from another origin, or with the ship at sea', async () => {
    const body = { good: 'salt', side: 'buy', units: 1, total: 1 }
    expect((await fetchWithHost('/api/market/trade', saltwick, json, { method: 'POST', body: JSON.stringify(body) })).status).toBe(401)

    const cookie = await signOn(saltwick)
    const market = await openMarket(saltwick, cookie)
    const total = quote(market, 'salt', 'buy', 1)
    const cross = await postTrade(saltwick, cookie, { ...body, total }, { origin: 'https://gullhaven.leaking.fyi' })
    expect(cross.status).toBe(403)

    expect((await requestTicket(saltwick, cookie, 'tidemoor')).status).toBe(201)
    const atSea = await marketAt(saltwick, cookie)
    expect(atSea.res.status).toBe(403)
    expect(atSea.body.data).toEqual({ market: 'at-sea' })
    // Neither a correct quote nor a wrong one should tell us whether the price moved.
    for (const offered of [total, total + 1]) {
      const refused = await postTrade(saltwick, cookie, { ...body, total: offered })
      expect(refused.status).toBe(403)
      expect(JSON.parse(refused.body)).not.toHaveProperty('data')
    }
    expect(await captainAt(saltwick, cookie)).toMatchObject({ coins: 100, port: null })
  })

  it('takes 60 trades per captain a minute', async () => {
    const cookie = await signOn(tidemoor)
    let market = await openMarket(tidemoor, cookie)
    for (let i = 0; i < 60; i++) {
      const side: TradeSide = i % 2 ? 'sell' : 'buy'
      const res = await postTrade(tidemoor, cookie, { good: 'iron', side, units: 1, total: quote(market, 'iron', side, 1) })
      expect(res.status, `trade ${i + 1}`).toBe(201)
      market = (JSON.parse(res.body) as TradeResponse).market
    }
    const res = await postTrade(tidemoor, cookie, { good: 'iron', side: 'buy', units: 1, total: quote(market, 'iron', 'buy', 1) })
    expect(res.status).toBe(429)
    expect(Number(res.headers['retry-after'])).toBeGreaterThan(0)
  })

  it('passes the ledger and payload checks on every host, with trades in the ledgers', async () => {
    for (const host of [saltwick, gullhaven]) {
      const res = await fetchWithHost('/api/leaks', host)
      const report = JSON.parse(res.body) as HostLeakReport
      expect(statuses(report)).toEqual({ cache: 'pass', payload: 'pass', cookie: 'pass', ledger: 'pass', sitemap: 'pass', image: 'pass' })
      expect(report.checks.find(check => check.id === 'ledger')!.detail).toMatch(/returned trades? named \w+\./)
    }

    const sea = JSON.parse((await fetchWithHost('/api/leaks/sea', 'leaking.fyi')).body) as SeaLeakSummary
    expect(sea.latest?.passed).toBe(true)
    for (const report of sea.latest!.hosts) {
      expect(statuses(report), report.host).toMatchObject({ payload: 'pass', ledger: 'pass' })
      if (['saltwick', 'gullhaven', 'tidemoor', null].includes(report.port))
        expect(statuses(report).ledger, report.host).toBe('pass')
    }
  })
})

describe('a blockade', async () => {
  await setupApp({ runtimeConfig: { seaEvent: 'blockade:tidemoor' } })

  it('turns away a ticket to the blockaded port, and spends no voyage', async () => {
    const cookie = await signOn(saltwick)
    const res = await requestTicket(saltwick, cookie, 'tidemoor')
    expect(res.status).toBe(423)
    expect(await captainAt(saltwick, cookie)).toMatchObject({ port: 'saltwick', voyages: 0 })
    expect((await requestTicket(saltwick, cookie, 'gullhaven')).status).toBe(201)
  })

  it('lets a ship docked there trade and leave', async () => {
    const cookie = await signOn(tidemoor)
    await trade(tidemoor, cookie, 'tea', 'buy', 2)
    expect((await requestTicket(tidemoor, cookie, 'saltwick')).status).toBe(201)
  })

  it('names the blockade on the chart', async () => {
    expect((await fetchWithHost('/', 'leaking.fyi', html)).body).toContain('a blockade of Tidemoor: no ship may sail there today')
  })
})

describe('a sea without a pinned seed day, as in production', async () => {
  await setupApp({ runtimeConfig: { seaSeedDay: '' } })

  it('draws each day\'s prices from that day\'s own date', async () => {
    const market = await openMarket(saltwick, await signOn(saltwick))
    const seed = deriveSeaKey(TEST_SEA_SECRET, 'day-seed')
    const port = seededPorts.find(entry => entry.id === 'saltwick')!
    const drawn = (day: string) => dayMarket(seed, day, { id: port.id, produces: port.public.produces, wants: port.private.wants, charter: port.private.charter }, null)
    const prices = (day: string) => market.goods.map(({ good, stock }) => [good, buyPrice(drawn(day)[good], stock), sellPrice(drawn(day)[good], stock)])

    expect(market.goods.map(({ good, buy, sell }) => [good, buy, sell])).toEqual(prices(market.day))
    expect(prices(market.day)).not.toEqual(prices(TEST_SEED_DAY))
  })
})
