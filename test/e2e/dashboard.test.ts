import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import type { ClosedPortResponse, DashboardResponse, FoundingRequest, HarbourOfficeStatus, PortSettings } from '../../shared/types/harbour-office'
import type { HostLeakReport } from '../../shared/types/leaks'
import type { MarketResponse } from '../../shared/types/market'
import { ABANDONED_AFTER_MS, freeAnchorages } from '../../shared/utils/harbour-office'
import { seededPorts } from '../../server/data/sea'
import { NORMAL_STOCK } from '../../server/utils/economy'
import { DASHBOARD_LIMIT } from '../../server/utils/rate-limits'
import { fetchWithHost } from '../utils'
import { captainAt, dock, hostOf, html, json, setCookies, signOn, ticketFor, trade, voyage } from './sea'
import { APEX, chartPorts, foundPort } from './harbour'
import { setupApp } from './setup'

function getDashboard(host: string, cookie?: string) {
  return fetchWithHost('/api/dashboard', host, cookie ? { cookie } : {})
}

async function dashboardOf(host: string, cookie: string): Promise<DashboardResponse> {
  const res = await getDashboard(host, cookie)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return JSON.parse(res.body) as DashboardResponse
}

function change(host: string, cookie: string | null, settings: PortSettings | Record<string, unknown>, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/dashboard', host, { ...json, ...(cookie && { cookie }), ...headers }, { method: 'PATCH', body: JSON.stringify(settings) })
}

function close(host: string, cookie: string | null, headers: Record<string, string> = {}) {
  return fetchWithHost('/api/dashboard', host, { ...(cookie && { cookie }), ...headers }, { method: 'DELETE' })
}

function refusalOf(res: { body: string }) {
  return (JSON.parse(res.body) as { data?: { reason?: string } }).data?.reason
}

async function marketAt(host: string, cookie: string): Promise<MarketResponse> {
  const res = await fetchWithHost('/api/market', host, { cookie })
  expect(res.status).toBe(200)
  return JSON.parse(res.body) as MarketResponse
}

describe('the harbour master\'s dashboard', async () => {
  await setupApp({
    // A route that runs a task now, in this suite's build only.
    nitro: {
      handlers: [{ route: '/__test/tasks/:name', handler: fileURLToPath(new URL('fixtures/run-task.ts', import.meta.url)) }],
    },
  })

  let port: string
  let host: string
  let master: string
  let canary: RegExp

  it('shows the harbour master the port, its server-only data included, and no canary', async () => {
    ({ id: port, host, cookie: master } = await foundPort())
    canary = new RegExp(`canary-${port}-`)

    const dashboard = await dashboardOf(host, master)
    expect(dashboard).toEqual({
      port: {
        id: port,
        name: port.charAt(0).toUpperCase() + port.slice(1),
        flag: '#0e7490',
        chart: expect.any(Object),
        produces: ['wool', 'iron'],
        wants: ['salt', 'fish'],
        fee: 3,
        language: 'en',
        charter: false,
        foundedAt: expect.any(String),
      },
      fees: { earned: 0, dockings: 0 },
      ledger: { count: 0, entries: [] },
      movesTo: expect.any(String),
      abandonedAt: expect.any(String),
    })
    expect(seededPorts.map(seeded => seeded.id)).toContain(dashboard.movesTo)
    // No trade yet: the port is abandoned 24 hours after its founding.
    expect(Date.parse(dashboard.abandonedAt) - Date.parse(dashboard.port.foundedAt)).toBe(ABANDONED_AFTER_MS)

    const page = await fetchWithHost('/dashboard', host, { ...html, cookie: master })
    expect(page.status).toBe(200)
    expect(page.headers['cache-control']).toBe('no-store')
    expect(page.body).toContain('The harbour master&#39;s dashboard')
    expect(page.body).toContain('data-testid="dashboard-settings"')
    expect(page.body).toContain('No trade has been made here yet.')
    expect(page.body).not.toMatch(canary)
  })

  it('refuses everyone but the harbour master of this port: a stranger, a captain, another port\'s harbour master', async () => {
    const captain = await signOn(host)
    // Another flag, so the pages of this port name its flag alone.
    const other = await foundPort({ flag: '#6d28d9' })
    // The other port's cookie, sent to this host as a browser never would.
    const forged = other.cookie
    for (const cookie of [undefined, captain, forged]) {
      const res = await getDashboard(host, cookie)
      expect(res.status).toBe(403)
      expect(refusalOf(res)).toBe('not-harbour-master')
      expect(res.body).not.toMatch(canary)
      expect(res.body).not.toContain('"wants"')

      const page = await fetchWithHost('/dashboard', host, { ...html, ...(cookie && { cookie }) })
      expect(page.status).toBe(403)
      expect(page.body).toContain('data-testid="dashboard-refused"')
      expect(page.body).not.toContain('data-testid="dashboard-settings"')

      expect((await change(host, cookie ?? null, { fee: 10, flag: '#b91c1c' })).status).toBe(403)
      expect((await close(host, cookie ?? null)).status).toBe(403)
    }
    // The other harbour master runs their own port, and only that.
    expect((await dashboardOf(other.host, other.cookie)).port.id).toBe(other.id)
    expect((await getDashboard(other.host, master)).status).toBe(403)
    // Nothing changed.
    expect((await dashboardOf(host, master)).port).toMatchObject({ fee: 3, flag: '#0e7490' })
    expect((await fetchWithHost('/', host, html)).status).toBe(200)
  })

  it('has no harbour master on a seeded port, and no dashboard on the apex', async () => {
    const seeded = await fetchWithHost('/dashboard', hostOf('saltwick'), html)
    expect(seeded.status).toBe(403)
    expect(seeded.body).toContain('one of the seeded ports')
    expect((await getDashboard(hostOf('saltwick'), master)).status).toBe(403)
    expect((await fetchWithHost('/dashboard', APEX, html)).status).toBe(404)
    expect((await getDashboard(APEX, master)).status).toBe(404)
  })

  it('refuses a change from another origin, and one that is not made of picks', async () => {
    expect((await change(host, master, { fee: 4, flag: '#b91c1c' }, { origin: `http://${hostOf('saltwick')}` })).status).toBe(403)
    for (const body of [{ fee: 11, flag: '#b91c1c' }, { fee: 4, flag: '#123456' }, { fee: 4 }, { fee: 4, flag: '#b91c1c', charter: true }])
      expect((await change(host, master, body)).status).toBe(400)
    expect((await dashboardOf(host, master)).port).toMatchObject({ fee: 3, flag: '#0e7490' })
  })

  let captain: string

  it('gives a port without the charter half the normal stock', async () => {
    const atSaltwick = await signOn(hostOf('saltwick'))
    const seeded = await marketAt(hostOf('saltwick'), atSaltwick)
    expect(seeded.goods.find(good => good.good === 'salt')!.stock).toBe(NORMAL_STOCK.produced)

    captain = await voyage(atSaltwick, 'saltwick', port)
    const market = await marketAt(host, captain)
    const stock = Object.fromEntries(market.goods.map(good => [good.good, good.stock]))
    expect(stock).toEqual({
      wool: NORMAL_STOCK.produced / 2,
      iron: NORMAL_STOCK.produced / 2,
      salt: NORMAL_STOCK.wanted / 2,
      fish: NORMAL_STOCK.wanted / 2,
      timber: NORMAL_STOCK.other / 2,
      tea: NORMAL_STOCK.other / 2,
    })
  })

  it('counts the fees earned, and keeps the ledger of this port\'s trades and no other\'s', async () => {
    expect((await dashboardOf(host, master)).fees).toEqual({ earned: 3, dockings: 1 })

    await trade(host, captain, 'iron', 'buy', 2)
    await trade(host, captain, 'wool', 'buy', 1)
    // Trades in other ports stay out of it.
    const elsewhere = await signOn(hostOf('gullhaven'))
    await trade(hostOf('gullhaven'), elsewhere, 'timber', 'buy', 1)

    const { ledger } = await dashboardOf(host, master)
    expect(ledger.count).toBe(2)
    expect(ledger.entries.map(entry => [entry.port, entry.good, entry.side, entry.units])).toEqual([[port, 'wool', 'buy', 1], [port, 'iron', 'buy', 2]])
    const page = await fetchWithHost('/dashboard', host, { ...html, cookie: master })
    expect(page.body).toContain('Bought 2 iron for')
    expect(page.body).not.toContain('timber for')
  })

  it('changes the fee and the flag, and the port, the chart and the market see both at once', async () => {
    // The cached quay and chart hold the old flag.
    for (const target of [host, APEX]) {
      await fetchWithHost('/', target, html)
      expect((await fetchWithHost('/', target, html)).body).toContain('#0e7490')
    }
    expect((await fetchWithHost('/', host, html)).body).toContain('--flag:#0e7490')

    const res = await change(host, master, { fee: 7, flag: '#b91c1c' })
    expect(res.status).toBe(200)
    expect(res.headers['cache-control']).toBe('no-store')
    expect((JSON.parse(res.body) as DashboardResponse).port).toMatchObject({ fee: 7, flag: '#b91c1c' })

    // The next request resolves the port anew: the quay is drawn in the new flag.
    const quay = await fetchWithHost('/', host, html)
    expect(quay.status).toBe(200)
    expect(quay.body).toContain('--flag:#b91c1c')
    expect(quay.body).not.toContain('#0e7490')
    // On the chart, in its data and in its cached page.
    expect((await chartPorts()).find(entry => entry.id === port)!.public.flag).toBe('#b91c1c')
    const chart = await fetchWithHost('/', APEX, html)
    expect(chart.body).toContain('#b91c1c')
    expect(chart.body).not.toContain('#0e7490')

    // The fee: the market tells the ship docked here, and the next ship pays it.
    expect((await marketAt(host, captain)).fee).toBe(7)
    const next = await signOn(hostOf('saltwick'))
    const cookie = await voyage(next, 'saltwick', port)
    expect((await captainAt(host, cookie))!.coins).toBe(100 - 7)
    expect((await dashboardOf(host, master)).fees).toEqual({ earned: 10, dockings: 2 })
  })

  it('keeps every page and the leak report clean, the dashboard included', async () => {
    for (const target of [APEX, host, hostOf('saltwick')]) {
      for (const path of ['/', '/api/ports', '/__tenancy', '/dashboard']) {
        const res = await fetchWithHost(path, target, html)
        expect(res.body).not.toMatch(canary)
      }
    }
    const report = JSON.parse((await fetchWithHost('/api/leaks', host)).body) as HostLeakReport
    expect(report.checks.map(check => [check.id, check.status])).toEqual([['cache', 'pass'], ['payload', 'pass'], ['cookie', 'pass'], ['ledger', 'pass'], ['sitemap', 'pass'], ['image', 'pass']])
    expect(report.checks.find(check => check.id === 'payload')?.detail).toContain('/dashboard')
  })

  it(`allows ${DASHBOARD_LIMIT.limit} changes to a port a minute`, async () => {
    const other = await foundPort({ flag: '#6d28d9' })
    for (let count = 0; count < DASHBOARD_LIMIT.limit; count++)
      expect((await change(other.host, other.cookie, { fee: 1 + (count % 10), flag: '#4d7c0f' })).status).toBe(200)
    const refused = await change(other.host, other.cookie, { fee: 5, flag: '#4d7c0f' })
    expect(refused.status).toBe(429)
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    // Another port is not held back by it.
    expect((await change(host, master, { fee: 7, flag: '#b91c1c' })).status).toBe(200)
  })

  it('closes the port: its host is uncharted waters, it is off the chart, and its ships are moved or turned back', async () => {
    // A ship lies here, and one is bound here from Tidemoor.
    const nearest = (await dashboardOf(host, master)).movesTo
    const atNearest = await signOn(hostOf(nearest))
    await voyage(atNearest, nearest, port)
    const bound = await signOn(hostOf('tidemoor'))
    const ticket = await ticketFor(hostOf('tidemoor'), bound, port)
    expect((await captainAt(hostOf('tidemoor'), bound))!.voyages).toBe(1)
    await fetchWithHost('/', APEX, html)

    const res = await close(host, master)
    expect(res.status).toBe(200)
    const closed = JSON.parse(res.body) as ClosedPortResponse
    // Four ships lie here: the captain who signed on here and this one, which
    // go to the nearest seeded port, and the two who sailed here from Saltwick,
    // which go back there, where their captains hold a cookie.
    const movedTo = nearest === 'saltwick'
      ? [{ port: 'saltwick', ships: 4 }]
      : [{ port: nearest, ships: 2 }, { port: 'saltwick', ships: 2 }].sort((a, b) => a.port.localeCompare(b.port))
    expect(closed).toEqual({ closed: port, moved: 4, movedTo, turnedBack: 1 })
    // The harbour master's cookie goes with it.
    expect(setCookies(res).some(cookie => /^harbourmaster=;|^__Host-harbourmaster=;/.test(cookie))).toBe(true)

    // Its host is uncharted waters from the next request on, every route of it.
    const quay = await fetchWithHost('/', host, html)
    expect(quay.status).toBe(404)
    expect(quay.body).toContain('Uncharted waters')
    expect((await fetchWithHost('/dashboard', host, { ...html, cookie: master })).status).toBe(404)
    expect((await getDashboard(host, master)).status).toBe(404)
    expect((await dock(host, ticket)).status).toBe(404)

    // It is off the chart, in its data and in its cached page.
    expect((await chartPorts()).map(entry => entry.id)).not.toContain(port)
    expect((await fetchWithHost('/', APEX, html)).body).not.toContain(`data-chart-port="${port}"`)

    // The ship that lay here lies at the nearest seeded port; the one bound here is back where it left, its voyage unspent.
    expect(await captainAt(hostOf(nearest), atNearest)).toMatchObject({ port: nearest, voyage: null })
    expect(await captainAt(hostOf('tidemoor'), bound)).toMatchObject({ port: 'tidemoor', voyage: null, voyages: 0 })

    // The restock task has no stock of it to keep.
    const restock = await fetchWithHost('/__test/tasks/market:restock', APEX)
    expect((JSON.parse(restock.body) as { result: { restocked: string[] } }).result.restocked).not.toContain(port)
  })

  it('founds no port of that name while it rests', async () => {
    const office = JSON.parse((await fetchWithHost('/api/harbour-office', APEX)).body) as HarbourOfficeStatus
    expect(office.retired).toEqual([port])
    const sea = await chartPorts()
    const seeded = sea.filter(entry => !entry.public.founded).map(entry => entry.public.chart)
    const founded = sea.filter(entry => entry.public.founded).map(entry => entry.public.chart)
    const again: FoundingRequest = { name: port, chart: freeAnchorages(seeded, founded)[0]!, produces: ['wool', 'iron'], wants: ['salt', 'fish'], flag: '#0e7490', language: 'en', fee: 3 }
    const res = await fetchWithHost('/api/harbour-office', APEX, json, { method: 'POST', body: JSON.stringify(again) })
    expect(res.status).toBe(409)
    expect(refusalOf(res)).toBe('name-taken')
    expect((await fetchWithHost('/', host, html)).status).toBe(404)
  })
})
