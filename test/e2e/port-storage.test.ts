import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startServer } from '@nuxt/test-utils/e2e'
import { afterAll, describe, expect, it } from 'vitest'
import type { SeaLeakSummary } from '../../shared/types/leaks'
import type { MarketResponse, TavernRumour } from '../../shared/types/market'
import { fetchWithHost } from '../utils'
import { hostOf, signOn, trade } from './sea'
import { setupApp } from './setup'

async function openMarket(port: string, cookie: string): Promise<MarketResponse> {
  const res = await fetchWithHost('/api/market', hostOf(port), { cookie })
  expect(res.status, port).toBe(200)
  return JSON.parse(res.body) as MarketResponse
}

const stockOf = (market: MarketResponse) => Object.fromEntries(market.goods.map(good => [good.good, good.stock]))

/** A rumour as it was heard, without its age, which grows while the test runs. */
function heard(rumour: TavernRumour | null) {
  expect(rumour).not.toBeNull()
  const { ageMinutes: _age, ...rest } = rumour!
  return rest
}

// A restart or a deploy starts the server again on the same volume. The day's
// stock and the tavern's rumour are kept in the database there, so the day
// goes on as it was: no port's stock is back to normal mid-day, and no tavern
// hears its rumour again at a new price and time.
describe('the sea, after a restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'leaking-fyi-restart-'))
  await setupApp({ runtimeConfig: { database: { path: join(dir, 'leaking.db') } } })

  afterAll(() => rmSync(dir, { recursive: true, force: true }))

  it('keeps every port\'s stock and every tavern\'s rumour, as they were', async () => {
    const port = 'saltwick'
    const cookie = await signOn(hostOf(port))
    const before = await openMarket(port, cookie)
    const good = before.goods.find(entry => entry.buy !== null)!.good
    const { market: traded } = await trade(hostOf(port), cookie, good, 'buy', 2)
    expect(stockOf(traded)[good]).toBe(stockOf(before)[good]! - 2)

    await startServer()

    const after = await openMarket(port, cookie)
    expect(stockOf(after)).toEqual(stockOf(traded))
    expect(heard(after.rumour)).toEqual(heard(before.rumour))
    expect(after.captain).toEqual(traded.captain)
    expect(after.ledger).toEqual(traded.ledger)
  })

  it('loses no change to the stock when two trades in one port run at once', async () => {
    const port = 'kelpford'
    const [first, second] = await Promise.all([signOn(hostOf(port)), signOn(hostOf(port))])
    const before = await openMarket(port, first)
    const [a, b] = before.goods.filter(entry => entry.buy !== null).map(entry => entry.good)

    // Different goods, so neither trade moves the price the other was quoted.
    await Promise.all([trade(hostOf(port), first, a!, 'buy', 3), trade(hostOf(port), second, b!, 'buy', 2)])

    const after = stockOf(await openMarket(port, first))
    expect(after).toEqual({ ...stockOf(before), [a!]: stockOf(before)[a!]! - 3, [b!]: stockOf(before)[b!]! - 2 })
  })

  it('leaves the leak report passing on every host', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
  })
})
