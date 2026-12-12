import { describe, expect, it } from 'vitest'
import type { Canary, PathFetcher } from '../../server/utils/leaks'
import { checkHost, readRenderMark, variesByHost } from '../../server/utils/leaks'

const host = 'saltwick.leaking.fyi'
const canaries: Canary[] = [
  { port: 'saltwick', value: 'canary-saltwick' },
  { port: 'gullhaven', value: 'canary-gullhaven' },
]
const now = () => new Date('2026-12-13T10:00:00.000Z')

function page(markHost: string, at = '2026-12-13T09:59:00.000Z', extra = ''): string {
  return `<html><body><p data-testid="rendered" data-rendered-host="${markHost}" data-rendered-at="${at}">…</p>${extra}</body></html>`
}

/** A fetcher that answers each path from a table, in order for repeated paths. */
function fetcher(routes: Record<string, (() => Response)[] | (() => Response)>): PathFetcher {
  const calls = new Map<string, number>()
  return async (path) => {
    const route = routes[path]
    if (!route)
      return new Response('Not found', { status: 404 })
    const count = calls.get(path) ?? 0
    calls.set(path, count + 1)
    return Array.isArray(route) ? route[Math.min(count, route.length - 1)]!() : route()
  }
}

const html = (body: string, headers: Record<string, string> = { vary: 'host' }) => () => new Response(body, { headers })
const json = (body: unknown) => () => Response.json(body)

const cleanRoutes = {
  '/': html(page(host)),
  '/__tenancy': json({ tenant: { id: 'saltwick', public: {} } }),
  '/api/ports': json([{ id: 'saltwick', public: {} }]),
}

async function check(routes: Parameters<typeof fetcher>[0]) {
  const report = await checkHost({ host, port: 'saltwick', fetch: fetcher(routes), canaries, now })
  return Object.fromEntries(report.checks.map(item => [item.id, item]))
}

describe('readRenderMark', () => {
  it('reads the host and time a page was rendered for', () => {
    expect(readRenderMark(page(host))).toEqual({ host, at: '2026-12-13T09:59:00.000Z' })
  })

  it('finds no mark in a page without one', () => {
    expect(readRenderMark('<html></html>')).toBeNull()
  })
})

describe('variesByHost', () => {
  it('finds host in a list, in any case', () => {
    expect(variesByHost('Accept-Encoding, Host')).toBe(true)
  })

  it('finds no host where there is none', () => {
    expect(variesByHost('accept-encoding, x-host')).toBe(false)
    expect(variesByHost(null)).toBe(false)
  })
})

describe('checkHost', () => {
  it('passes a host whose responses are its own and hold no canary', async () => {
    const report = await checkHost({ host, port: 'saltwick', fetch: fetcher(cleanRoutes), canaries, now })
    expect(report).toMatchObject({ host, port: 'saltwick', checkedAt: '2026-12-13T10:00:00.000Z' })
    expect(report.checks.map(item => [item.id, item.status])).toEqual([
      ['cache', 'pass'],
      ['payload', 'pass'],
      ['cookie', 'pending'],
      ['ledger', 'pending'],
    ])
  })

  it('says when both requests were answered by the same cache entry', async () => {
    const { cache } = await check(cleanRoutes)
    expect(cache!.detail).toBe('Both requests got this host\'s own cache entry, rendered at 2026-12-13T09:59:00.000Z.')
  })

  it('says when the page was rendered afresh', async () => {
    const { cache } = await check({
      ...cleanRoutes,
      '/': [html(page(host, '2026-12-13T09:59:00.000Z')), html(page(host, '2026-12-13T09:59:30.000Z'))],
    })
    expect(cache).toMatchObject({ status: 'pass', detail: 'Rendered for this host at 2026-12-13T09:59:30.000Z.' })
  })

  it('fails when the cache hands this host the page of another', async () => {
    const { cache } = await check({ ...cleanRoutes, '/': [html(page(host)), html(page('gullhaven.leaking.fyi'))] })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ was rendered for gullhaven.leaking.fyi.' })
  })

  it('fails when the cached page does not vary by host', async () => {
    const { cache } = await check({ ...cleanRoutes, '/': html(page(host), { vary: 'accept-encoding' }) })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ is cached without Vary: host.' })
  })

  it('fails when the page carries no render mark', async () => {
    const { cache } = await check({ ...cleanRoutes, '/': html('<html></html>') })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ carries no render mark.' })
  })

  it('fails when the page is not answered', async () => {
    const { cache } = await check({ ...cleanRoutes, '/': () => new Response('', { status: 500 }) })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ answered 500.' })
  })

  it('fails when the page holds a canary, naming the port and the path', async () => {
    const { payload } = await check({ ...cleanRoutes, '/': html(page(host, undefined, '"canary-gullhaven"')) })
    expect(payload).toMatchObject({ status: 'fail', detail: 'Found the canary of gullhaven in /.' })
  })

  it('fails when an API response holds a canary', async () => {
    const { payload } = await check({
      ...cleanRoutes,
      '/__tenancy': json({ tenant: { id: 'saltwick', canary: 'canary-saltwick' } }),
      '/api/ports': json([{ id: 'gullhaven', canary: 'canary-gullhaven' }]),
    })
    expect(payload).toMatchObject({
      status: 'fail',
      detail: 'Found the canary of saltwick in /__tenancy, the canary of gullhaven in /api/ports.',
    })
  })

  it('fails a check that cannot run, and runs the others', async () => {
    const report = await checkHost({
      host,
      port: 'saltwick',
      canaries,
      now,
      fetch: async () => {
        throw new Error('connection refused')
      },
    })
    expect(report.checks.map(item => [item.id, item.status])).toEqual([
      ['cache', 'fail'],
      ['payload', 'fail'],
      ['cookie', 'pending'],
      ['ledger', 'pending'],
    ])
    expect(report.checks[0]!.detail).toBe('The check could not run: connection refused.')
  })
})
