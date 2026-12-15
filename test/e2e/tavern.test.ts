import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { rumourSubject } from '../../server/utils/economy'
import { deriveSeaKey } from '../../server/utils/sea-secret'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import type { MarketResponse, TavernRumour, TradeResponse } from '../../shared/types/market'
import type { GoodId } from '../../shared/utils/goods'
import { rumourAge, rumourText } from '../../app/utils/sea-text'
import { inHtml, translator } from '../i18n'
import { fetchWithHost } from '../utils'
import { hostOf, html, json, signOn } from './sea'
import { setupApp, TEST_SEA_SECRET, TEST_SEED_DAY } from './setup'

const ports = seededPorts.map(port => port.id)

async function openMarket(port: string, cookie: string): Promise<MarketResponse> {
  const res = await fetchWithHost('/api/market', hostOf(port), { cookie })
  expect(res.status, port).toBe(200)
  return JSON.parse(res.body) as MarketResponse
}

/** The rumour in a port's tavern, as a captain newly signed on there is told it. */
async function rumourAt(port: string): Promise<TavernRumour> {
  const { rumour } = await openMarket(port, await signOn(hostOf(port)))
  expect(rumour, port).not.toBeNull()
  return rumour!
}

/** The price a rumour tells of, as the port it is about has it now. */
async function priceNow(rumour: TavernRumour): Promise<number | null> {
  const market = await openMarket(rumour.port, await signOn(hostOf(rumour.port)))
  const good = market.goods.find(entry => entry.good === rumour.good)!
  return rumour.side === 'buy' ? good.buy : good.sell
}

/** Buys as many units of `good` at `port` as a new captain's coins and hold allow. */
async function buyOut(port: string, good: GoodId): Promise<void> {
  const cookie = await signOn(hostOf(port))
  const market = await openMarket(port, cookie)
  const totals = market.goods.find(entry => entry.good === good)!.buyTotals.filter(total => total <= market.captain.coins)
  expect(totals.length, `${good} at ${port}`).toBeGreaterThan(0)
  const res = await fetchWithHost('/api/market/trade', hostOf(port), { ...json, cookie }, {
    method: 'POST',
    body: JSON.stringify({ good, side: 'buy', units: totals.length, total: totals.at(-1) }),
  })
  expect(res.status).toBe(201)
  expect((JSON.parse(res.body) as TradeResponse).trade.units).toBe(totals.length)
}

describe('the tavern', async () => {
  await setupApp()
  const seed = deriveSeaKey(TEST_SEA_SECRET, 'day-seed')

  it('tells one rumour in every port, about another port, matching that port\'s price at the age shown', async () => {
    // Trades in the port the first tavern hears of move its price before the
    // rumour is heard: the rumour reads the market as it stands, not the day's
    // prices at normal stock.
    const first = rumourSubject(seed, TEST_SEED_DAY, ports[0]!, ports)!
    await buyOut(first.port, first.good)

    const start = Date.now()
    const rumours = new Map<string, TavernRumour>()
    for (const port of ports)
      rumours.set(port, await rumourAt(port))
    const end = Date.now()

    for (const [port, rumour] of rumours) {
      // The seed says what each tavern hears of: another port.
      const subject = rumourSubject(seed, TEST_SEED_DAY, port, ports)!
      expect(rumour).toMatchObject({ ...subject, name: seededPorts.find(other => other.id === rumour.port)!.public.name })
      expect(rumour.port).not.toBe(port)

      // Heard just now, at the price that port has.
      expect(Date.parse(rumour.heardAt)).toBeGreaterThanOrEqual(start - 1000)
      expect(Date.parse(rumour.heardAt)).toBeLessThanOrEqual(end)
      expect(rumour.ageMinutes).toBe(0)
      expect(rumour.price, `${port} hears of ${rumour.good} at ${rumour.port}`).toBe(await priceNow(rumour))

      // One rumour a day: asked again, the tavern tells the same one.
      expect(await rumourAt(port)).toEqual(rumour)
    }

    // The market page tells it, rendered on the server.
    const port = ports[1]!
    const page = await fetchWithHost('/market', hostOf(port), { ...html, cookie: await signOn(hostOf(port)) })
    const rumour = rumours.get(port)!
    expect(page.body).toContain('data-testid="tavern"')
    expect(page.body).toContain(`data-rumour-port="${rumour.port}"`)
    // Told in the port's own language.
    const t = translator(seededPorts.find(other => other.id === port)!.public.language)
    expect(page.body).toContain(inHtml(rumourText(t, rumour)))
    expect(page.body).toContain(inHtml(rumourAge(t, 0)))
  })

  it('keeps the rumour as it was heard while the real price moves on', async () => {
    const port = ports[2]!
    const heard = await rumourAt(port)
    expect(heard.price).toBe(await priceNow(heard))

    for (let i = 0; i < 5 && await priceNow(heard) === heard.price; i++)
      await buyOut(heard.port, heard.good)
    expect(await priceNow(heard)).not.toBe(heard.price)

    expect(await rumourAt(port)).toEqual(heard)
  })

  it('tells nothing to a stranger, or to a ship docked elsewhere', async () => {
    const stranger = await fetchWithHost('/api/market', hostOf('saltwick'))
    expect(stranger.status).toBe(401)
    expect(stranger.body).not.toContain('rumour')
    const page = await fetchWithHost('/market', hostOf('saltwick'), html)
    expect(page.body).not.toContain('data-testid="tavern"')
    expect(page.body).not.toContain('data-rumour-port')
  })

  it('leaves the leak report passing on every host', async () => {
    // The rumours crossed between ports on purpose; nothing else did. A port
    // without trades has no ledger to check yet.
    for (const port of ports) {
      const report = JSON.parse((await fetchWithHost('/api/leaks', hostOf(port))).body) as HostLeakReport
      expect(Object.fromEntries(report.checks.map(check => [check.id, check.status])), port)
        .toEqual({ cache: 'pass', payload: 'pass', cookie: 'pass', ledger: 'pass', sitemap: 'pass', image: 'pass' })
    }
    const sea = JSON.parse((await fetchWithHost('/api/leaks/sea', 'leaking.fyi')).body) as SeaLeakSummary
    expect(sea.latest?.passed).toBe(true)
  })
})
