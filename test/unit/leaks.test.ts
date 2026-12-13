import { describe, expect, it } from 'vitest'
import type { Canary, HostFetcher, PathFetcher, PathInit } from '../../server/utils/leaks'
import { checkHost, parseSetCookie, readRenderMark, sessionCookieProblem, variesByHost } from '../../server/utils/leaks'

const host = 'saltwick.leaking.fyi'
const canaries: Canary[] = [
  { port: 'saltwick', value: 'canary-saltwick' },
  { port: 'gullhaven', value: 'canary-gullhaven' },
]
const now = () => new Date('2026-12-13T10:00:00.000Z')

function page(markHost: string, at = '2026-12-13T09:59:00.000Z', extra = ''): string {
  return `<html><body><p data-testid="rendered" data-rendered-host="${markHost}" data-rendered-at="${at}">…</p>${extra}</body></html>`
}

type Route = (init: PathInit) => Response | Promise<Response>

/**
 * A fetcher that answers from a table keyed by path, or by method and path
 * such as `POST /api/captain`, in order for repeated requests.
 */
function fetcher(routes: Record<string, Route[] | Route>): PathFetcher {
  const calls = new Map<string, number>()
  return async (path, init = {}) => {
    const key = `${init.method ?? 'GET'} ${path}`
    const route = routes[key] ?? (init.method && init.method !== 'GET' ? undefined : routes[path])
    if (!route)
      return new Response('Not found', { status: 404 })
    const count = calls.get(key) ?? 0
    calls.set(key, count + 1)
    return Array.isArray(route) ? route[Math.min(count, route.length - 1)]!(init) : route(init)
  }
}

const html = (body: string, headers: Record<string, string> = { vary: 'host' }) => () => new Response(body, { headers })
const json = (body: unknown) => () => Response.json(body)

const COOKIE = '__Host-captain=v1.token.signature; Max-Age=2592000; Path=/; HttpOnly; Secure; SameSite=Lax'

/**
 * A port that signs a captain on as the leak report expects: one host-only
 * cookie, the captain known by it here, and removed when asked. `cookie`
 * replaces the `Set-Cookie` header of the sign-on.
 */
function captainRoutes(options: { cookie?: string[] } = {}) {
  let name: string | null = null
  const removed: string[] = []
  const signedIn = (init: PathInit) => !!name && init.headers?.cookie === '__Host-captain=v1.token.signature'
  return {
    removed,
    routes: {
      'POST /api/captain': (init: PathInit) => {
        name = (JSON.parse(init.body!) as { name: string }).name
        const headers = new Headers({ 'content-type': 'application/json' })
        for (const cookie of options.cookie ?? [COOKIE])
          headers.append('set-cookie', cookie)
        return new Response(JSON.stringify({ captain: { name } }), { status: 201, headers })
      },
      'GET /api/captain': (init: PathInit) => Response.json({ captain: signedIn(init) ? { name } : null }),
      'DELETE /api/captain': (init: PathInit) => {
        if (!signedIn(init))
          return new Response(null, { status: 404 })
        removed.push(name!)
        return new Response(null, { status: 204 })
      },
    } satisfies Record<string, Route>,
  }
}

/** Other hosts that refuse every cookie, as they should. */
const refusingHosts: HostFetcher = async () => Response.json({ captain: null })
const otherHosts = ['leaking.fyi', 'gullhaven.leaking.fyi']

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

/** The routes of a port that leaks nothing, with a fresh captain desk. */
function cleanPort() {
  const captains = captainRoutes()
  return {
    removed: captains.removed,
    routes: {
      '/': html(page(host)),
      '/__tenancy': json({ tenant: { id: 'saltwick', public: {} } }),
      '/api/ports': json([{ id: 'saltwick', public: {} }]),
      ...captains.routes,
    } as Record<string, Route[] | Route>,
  }
}

async function check(routes: Record<string, Route[] | Route>, options: { fetchAs?: HostFetcher, port?: string | null, host?: string } = {}) {
  const report = await checkHost({
    host: options.host ?? host,
    port: options.port === undefined ? 'saltwick' : options.port,
    fetch: fetcher(routes),
    fetchAs: options.fetchAs ?? refusingHosts,
    otherHosts,
    canaries,
    now,
  })
  return Object.fromEntries(report.checks.map(item => [item.id, item]))
}

describe('checkHost', () => {
  it('passes a host whose responses are its own and hold no canary', async () => {
    const { routes, removed } = cleanPort()
    const report = await checkHost({ host, port: 'saltwick', fetch: fetcher(routes), fetchAs: refusingHosts, otherHosts, canaries, now })
    expect(report).toMatchObject({ host, port: 'saltwick', checkedAt: '2026-12-13T10:00:00.000Z' })
    expect(report.checks.map(item => [item.id, item.status])).toEqual([
      ['cache', 'pass'],
      ['payload', 'pass'],
      ['cookie', 'pass'],
      ['ledger', 'pending'],
    ])
    expect(removed).toHaveLength(1)
  })

  it('says when both requests were answered by the same cache entry', async () => {
    const { cache } = await check(cleanPort().routes)
    expect(cache!.detail).toBe('Both requests got this host\'s own cache entry, rendered at 2026-12-13T09:59:00.000Z.')
  })

  it('says when the page was rendered afresh', async () => {
    const { cache } = await check({
      ...cleanPort().routes,
      '/': [html(page(host, '2026-12-13T09:59:00.000Z')), html(page(host, '2026-12-13T09:59:30.000Z'))],
    })
    expect(cache).toMatchObject({ status: 'pass', detail: 'Rendered for this host at 2026-12-13T09:59:30.000Z.' })
  })

  it('fails when the cache hands this host the page of another', async () => {
    const { cache } = await check({ ...cleanPort().routes, '/': [html(page(host)), html(page('gullhaven.leaking.fyi'))] })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ was rendered for gullhaven.leaking.fyi.' })
  })

  it('fails when the cached page does not vary by host', async () => {
    const { cache } = await check({ ...cleanPort().routes, '/': html(page(host), { vary: 'accept-encoding' }) })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ is cached without Vary: host.' })
  })

  it('fails when the page carries no render mark', async () => {
    const { cache } = await check({ ...cleanPort().routes, '/': html('<html></html>') })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ carries no render mark.' })
  })

  it('fails when the page is not answered', async () => {
    const { cache } = await check({ ...cleanPort().routes, '/': () => new Response('', { status: 500 }) })
    expect(cache).toMatchObject({ status: 'fail', detail: '/ answered 500.' })
  })

  it('fails when the page holds a canary, naming the port and the path', async () => {
    const { payload } = await check({ ...cleanPort().routes, '/': html(page(host, undefined, '"canary-gullhaven"')) })
    expect(payload).toMatchObject({ status: 'fail', detail: 'Found the canary of gullhaven in /.' })
  })

  it('fails when an API response holds a canary', async () => {
    const { payload } = await check({
      ...cleanPort().routes,
      '/__tenancy': json({ tenant: { id: 'saltwick', canary: 'canary-saltwick' } }),
      '/api/ports': json([{ id: 'gullhaven', canary: 'canary-gullhaven' }]),
    })
    expect(payload).toMatchObject({
      status: 'fail',
      detail: 'Found the canary of saltwick in /__tenancy, the canary of gullhaven in /api/ports.',
    })
  })

  it('searches the captain\'s own response for canaries too', async () => {
    const { routes } = cleanPort()
    const { payload } = await check({
      ...routes,
      'GET /api/captain': init => Response.json({ captain: { name: 'x' }, fee: 'canary-saltwick', cookie: init.headers?.cookie }),
    })
    expect(payload).toMatchObject({ status: 'fail', detail: 'Found the canary of saltwick in /api/captain.' })
  })

  it('fails a check that cannot run, and runs the others', async () => {
    const report = await checkHost({
      host,
      port: 'saltwick',
      canaries,
      now,
      otherHosts,
      fetchAs: refusingHosts,
      fetch: async () => {
        throw new Error('connection refused')
      },
    })
    expect(report.checks.map(item => [item.id, item.status])).toEqual([
      ['cache', 'fail'],
      ['payload', 'fail'],
      ['cookie', 'fail'],
      ['ledger', 'pending'],
    ])
    expect(report.checks[0]!.detail).toBe('The check could not run: connection refused.')
  })
})

describe('the cookie check', () => {
  it('describes a cookie scoped to this host', async () => {
    const { cookie } = await check(cleanPort().routes)
    expect(cookie).toMatchObject({
      status: 'pass',
      detail: '__Host-captain is host-only, HttpOnly, SameSite=Lax and Secure, the cached page holds no captain, and the 2 other hosts refuse it.',
    })
  })

  it('passes the apex, which refuses to sign anyone on and sets no cookie', async () => {
    const { cookie } = await check({ '/': html(page('leaking.fyi')) }, { host: 'leaking.fyi', port: null })
    expect(cookie).toMatchObject({ status: 'pass', detail: 'The apex holds no session: signing on here is refused, and no cookie is set.' })
  })

  it('fails the apex when it signs a captain on', async () => {
    const { routes } = captainRoutes()
    const { cookie } = await check({ '/': html(page('leaking.fyi')), ...routes }, { host: 'leaking.fyi', port: null })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'Signing on at the apex answered 201, though the apex holds no session.' })
  })

  it('fails the apex when it sets a cookie, even while refusing', async () => {
    const refusal = () => new Response(null, { status: 404, headers: { 'set-cookie': 'captain=x; Path=/' } })
    const { cookie } = await check({ '/': html(page('leaking.fyi')), 'POST /api/captain': refusal }, { host: 'leaking.fyi', port: null })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'The apex set captain, though it holds no session.' })
  })

  it('fails when signing on is refused', async () => {
    const { cookie } = await check({ ...cleanPort().routes, 'POST /api/captain': () => new Response(null, { status: 503 }) })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'Signing on answered 503.' })
  })

  it('fails when signing on sets no cookie, or more than one', async () => {
    const none = captainRoutes({ cookie: [] })
    expect((await check({ ...cleanPort().routes, ...none.routes })).cookie)
      .toMatchObject({ status: 'fail', detail: 'Signing on set 0 cookies, where one was expected.' })
    const two = captainRoutes({ cookie: [COOKIE, 'tracker=1; Path=/'] })
    expect((await check({ ...cleanPort().routes, ...two.routes })).cookie)
      .toMatchObject({ status: 'fail', detail: 'Signing on set 2 cookies, where one was expected.' })
  })

  it('fails a cookie for every host below a domain, and still removes the captain', async () => {
    const captains = captainRoutes({ cookie: [`${COOKIE}; Domain=leaking.fyi`] })
    const { cookie } = await check({ ...cleanPort().routes, ...captains.routes })
    expect(cookie).toMatchObject({ status: 'fail', detail: '__Host-captain names Domain=leaking.fyi, which hands it to every host below that domain.' })
    expect(captains.removed).toHaveLength(1)
  })

  it('fails when another host takes this host\'s cookie', async () => {
    const lenient: HostFetcher = async other => Response.json({ captain: other === 'gullhaven.leaking.fyi' ? { name: 'x' } : null })
    const { cookie } = await check(cleanPort().routes, { fetchAs: lenient })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'gullhaven.leaking.fyi took the cookie of this host for the captain.' })
  })

  it('fails when this host does not know the captain by its cookie', async () => {
    const { cookie } = await check({ ...cleanPort().routes, 'GET /api/captain': json({ captain: null }) })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'This host does not know the captain by the cookie it set (200).' })
  })

  it('fails when the cached page holds the captain who requested it', async () => {
    const captains = captainRoutes()
    let signedOn = ''
    const { cookie } = await check({
      ...cleanPort().routes,
      ...captains.routes,
      'POST /api/captain': (init) => {
        signedOn = (JSON.parse(init.body!) as { name: string }).name
        return captains.routes['POST /api/captain'](init)
      },
      '/': [html(page(host)), html(page(host)), () => new Response(page(host, undefined, signedOn), { headers: { vary: 'host' } })],
    })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'The cached page holds the captain who requested it.' })
  })

  it('fails when the captain it signed on cannot be removed', async () => {
    const { cookie } = await check({ ...cleanPort().routes, 'DELETE /api/captain': () => new Response(null, { status: 500 }) })
    expect(cookie).toMatchObject({ status: 'fail', detail: 'The captain signed on for the check could not be removed: signing off answered 500.' })
  })
})

describe('parseSetCookie', () => {
  it('reads the name, the value and the attributes', () => {
    const cookie = parseSetCookie('__Host-captain=v1.a.b; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax')
    expect(cookie.name).toBe('__Host-captain')
    expect(cookie.value).toBe('v1.a.b')
    expect(Object.fromEntries(cookie.attributes)).toEqual({ 'max-age': '60', 'path': '/', 'httponly': true, 'secure': true, 'samesite': 'Lax' })
  })

  it('keeps an equals sign in the value', () => {
    expect(parseSetCookie('a=b=c; Path=/').value).toBe('b=c')
  })
})

describe('sessionCookieProblem', () => {
  const problem = (target: string, header: string) => sessionCookieProblem(target, parseSetCookie(header))

  it('accepts a host-only, __Host- cookie on a host of the sea', () => {
    expect(problem(host, COOKIE)).toBeNull()
  })

  it('accepts a plain name on *.localhost, served over HTTP', () => {
    expect(problem('saltwick.localhost', 'captain=x; Path=/; HttpOnly; SameSite=Lax')).toBeNull()
  })

  it.each([
    ['a Domain', `${COOKIE}; Domain=.leaking.fyi`, '__Host-captain names Domain=.leaking.fyi, which hands it to every host below that domain.'],
    ['another Path', '__Host-captain=x; Path=/api; HttpOnly; Secure; SameSite=Lax', '__Host-captain has Path=/api, not Path=/.'],
    ['no Path', '__Host-captain=x; HttpOnly; Secure; SameSite=Lax', '__Host-captain has no Path, not Path=/.'],
    ['no HttpOnly', '__Host-captain=x; Path=/; Secure; SameSite=Lax', '__Host-captain has no HttpOnly, so the page\'s scripts can read it.'],
    ['SameSite=None', '__Host-captain=x; Path=/; HttpOnly; Secure; SameSite=None', '__Host-captain has SameSite=None, so requests from other sites carry it.'],
    ['no SameSite', '__Host-captain=x; Path=/; HttpOnly; Secure', '__Host-captain has no SameSite, so requests from other sites carry it.'],
    ['no __Host- prefix', 'captain=x; Path=/; HttpOnly; Secure; SameSite=Lax', 'captain has no __Host- prefix, so another subdomain could set it for this host.'],
    ['the prefix without Secure', '__Host-captain=x; Path=/; HttpOnly; SameSite=Lax', '__Host-captain has the __Host- prefix but no Secure, so browsers refuse it.'],
  ])('finds %s', (_, header, detail) => {
    expect(problem(host, header)).toBe(detail)
  })
})
