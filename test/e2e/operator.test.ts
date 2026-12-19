import { describe, expect, it } from 'vitest'
import type { FoundingRequest, FoundingResponse } from '../../shared/types/harbour-office'
import type { HostLeakReport } from '../../shared/types/leaks'
import type { LookupStats, OperatorResponse } from '../../shared/types/operator'
import { freeAnchorages } from '../../shared/utils/harbour-office'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { hostOf, html, json } from './sea'
import { setupApp } from './setup'

const APEX = 'leaking.fyi'
const OPERATOR = 'harbourmaster.leaking.fyi'

const TEN_MINUTES_MS = 10 * 60 * 1000
/** Long enough for a test that waits out the scheduled tasks (up to 45 s) and then makes its requests. */
const SCHEDULED_TASKS_TEST_TIMEOUT_MS = 90_000

/**
 * Waits until the scheduled tasks, which run every ten minutes and request
 * hosts of the sea themselves, are clear of the next few seconds, so the
 * counts this suite compares are moved by its own requests alone.
 */
async function clearOfScheduledTasks(): Promise<void> {
  const sinceTick = Date.now() % TEN_MINUTES_MS
  const wait = sinceTick > TEN_MINUTES_MS - 15_000 ? TEN_MINUTES_MS - sinceTick + 30_000 : sinceTick < 30_000 ? 30_000 - sinceTick : 0
  if (wait)
    await new Promise(resolve => setTimeout(resolve, wait))
}

async function operator(): Promise<OperatorResponse> {
  const res = await fetchWithHost('/api/operator', OPERATOR)
  expect(res.status).toBe(200)
  expect(res.headers['cache-control']).toBe('no-store')
  return JSON.parse(res.body) as OperatorResponse
}

async function stats(): Promise<LookupStats> {
  return (await operator()).lookup
}

/** How each count moved between two readings. */
function moved(before: LookupStats, after: LookupStats) {
  return {
    lookups: after.lookups - before.lookups,
    calls: after.calls - before.calls,
    hits: after.hits - before.hits,
    ports: after.cached.ports - before.cached.ports,
    empty: after.cached.empty - before.cached.empty,
  }
}

async function found(name: string): Promise<FoundingResponse> {
  const res = await fetchWithHost('/api/harbour-office', APEX, json, {
    method: 'POST',
    body: JSON.stringify({
      name,
      chart: freeAnchorages(seededPorts.map(port => port.public.chart), [])[0]!,
      produces: ['wool', 'iron'],
      wants: ['salt', 'fish'],
      flag: '#0e7490',
      language: 'en',
      fee: 3,
    } satisfies FoundingRequest),
  })
  expect(res.status).toBe(201)
  return JSON.parse(res.body) as FoundingResponse
}

describe('the operator host', async () => {
  await setupApp()

  it('resolves to the apex state as a reserved subdomain, with no port', async () => {
    const res = await fetchWithHost('/__tenancy', OPERATOR)
    const { tenant, tenancy } = JSON.parse(res.body) as { tenant: unknown, tenancy: Record<string, unknown> }
    expect(tenant).toBeNull()
    expect(tenancy).toEqual({ state: 'apex', tenantId: null, host: OPERATOR, rootDomain: APEX, subdomain: 'harbourmaster', reserved: true })
  })

  it('shows the operator view at /, and no sea chart', async () => {
    const res = await fetchWithHost('/', OPERATOR, html)
    expect(res.status).toBe(200)
    expect(res.body).toContain('Harbourmaster')
    expect(res.body).toContain('Reading the harbourmaster')
    expect(res.body).not.toContain('Every ship leaks. No port does.')
    expect(res.body).toContain(`data-rendered-host="${OPERATOR}"`)
  })

  it('lists every seeded port by its public data alone, and the counts', async () => {
    const answer = await operator()
    expect(answer.ports).toEqual(seededPorts.map(port => ({ id: port.id, public: port.public })))
    expect(answer.foundedLimit).toBe(200)
    expect(answer.lookup).toMatchObject({ cache: { maxAge: 60, unknownMaxAge: 10, maxEntries: 1000 } })
    const body = JSON.stringify(answer)
    for (const port of seededPorts)
      expect(body).not.toContain(port.canary)
  })

  it('answers its numbers on no other host', async () => {
    for (const host of [APEX, 'www.leaking.fyi', hostOf('saltwick')])
      expect((await fetchWithHost('/api/operator', host)).status).toBe(404)
    expect((await fetchWithHost('/api/operator', 'nowhere.leaking.fyi')).status).toBe(404)
  })

  it('is not served the pages and routes scoped to the apex', async () => {
    for (const path of ['/found', '/captains', '/leaks'])
      expect((await fetchWithHost(path, OPERATOR, html)).status, path).toBe(404)
    for (const path of ['/api/captains', '/api/harbour-office', '/api/leaks/sea'])
      expect((await fetchWithHost(path, OPERATOR)).status, path).toBe(404)
  })

  it('is not served the pages and routes scoped to a port', async () => {
    for (const path of ['/market', '/dock', '/turned-away', '/harbour-master', '/dashboard'])
      expect((await fetchWithHost(path, OPERATOR, html)).status, path).toBe(404)
    for (const path of ['/api/captain', '/api/market', '/api/harbour-master', '/api/dashboard'])
      expect((await fetchWithHost(path, OPERATOR)).status, path).toBe(404)
  })

  it('is served the routes with no scope', async () => {
    for (const path of ['/api/ports', '/api/today', '/api/leaks'])
      expect((await fetchWithHost(path, OPERATOR)).status, path).toBe(200)
  })

  it('passes the leak report', async () => {
    const report = JSON.parse((await fetchWithHost('/api/leaks', OPERATOR)).body) as HostLeakReport
    expect(report.host).toBe(OPERATOR)
    expect(report.port).toBeNull()
    expect(report.checks.map(check => [check.id, check.status])).toEqual([['cache', 'pass'], ['payload', 'pass'], ['cookie', 'pass'], ['ledger', 'pass'], ['sitemap', 'pass'], ['image', 'pass']])
  })

  it('is never asked of the resolver, though an unknown host and the root domain are', async () => {
    await clearOfScheduledTasks()
    let before = await stats()
    for (const path of ['/', '/api/ports', '/__tenancy', '/found'])
      await fetchWithHost(path, OPERATOR, html)
    expect(moved(before, await stats())).toEqual({ lookups: 0, calls: 0, hits: 0, ports: 0, empty: 0 })

    // `www` is the apex, and never reaches a resolver either.
    before = await stats()
    await fetchWithHost('/', 'www.leaking.fyi', html)
    expect(moved(before, await stats())).toMatchObject({ lookups: 0, calls: 0 })

    // A seeded port is found by the subdomain resolver before the lookup.
    before = await stats()
    await fetchWithHost('/', hostOf('saltwick'), html)
    expect(moved(before, await stats())).toMatchObject({ lookups: 0, calls: 0 })

    // An unknown host asks the resolver once, then the cache. Asked for JSON:
    // the error page of an HTML request resolves the host a second time.
    before = await stats()
    expect((await fetchWithHost('/api/ports', 'uncharted.leaking.fyi')).status).toBe(404)
    expect((await fetchWithHost('/api/ports', 'uncharted.leaking.fyi')).status).toBe(404)
    expect(moved(before, await stats())).toEqual({ lookups: 2, calls: 1, hits: 1, ports: 0, empty: 1 })

    // The root domain is asked of the lookup resolver too, as no resolver
    // before it matches: the cache keeps its "no port here" as well.
    before = await stats()
    await fetchWithHost('/api/ports', APEX)
    await fetchWithHost('/api/ports', APEX)
    const apex = moved(before, await stats())
    expect(apex.lookups).toBe(2)
    expect(apex.calls).toBeLessThanOrEqual(1)
  }, SCHEDULED_TASKS_TEST_TIMEOUT_MS)

  it('counts a founded port into the cache, and its requests as hits', async () => {
    await clearOfScheduledTasks()
    const name = 'mistholm'
    const host = hostOf(name)

    // Before it is founded, its host is cached as no port.
    let before = await stats()
    expect((await fetchWithHost('/', host, html)).status).toBe(404)
    // The page and its error page, which resolves the host again, from the cache.
    expect(moved(before, await stats())).toEqual({ lookups: 2, calls: 1, hits: 1, ports: 0, empty: 1 })

    // Founding drops the cached answer, from the module's cache and the count.
    before = await stats()
    const { port } = await found(name)
    const founded = await stats()
    expect(moved(before, founded)).toMatchObject({ ports: 0, empty: -1 })
    expect((await operator()).ports.at(-1)).toEqual(port)

    // The first request asks the resolver, which finds the port; the rest are hits.
    for (let i = 0; i < 4; i++)
      expect((await fetchWithHost('/', host, html)).status).toBe(200)
    const after = await stats()
    expect(moved(founded, after)).toMatchObject({ calls: 1, ports: 1, empty: 0 })
    expect(after.lookups - founded.lookups).toBeGreaterThanOrEqual(4)
    expect(after.hits - founded.hits).toBeGreaterThanOrEqual(3)
    expect(after.hitRate).toBe(after.hits / after.lookups)
  }, SCHEDULED_TASKS_TEST_TIMEOUT_MS)
})
