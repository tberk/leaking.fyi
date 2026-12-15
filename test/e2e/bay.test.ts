import { describe, expect, it } from 'vitest'
import type { VoyageResponse } from '../../shared/types/captains'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import { readOgImage, readRenderMark, readRobotsSitemaps, readSitemapLocs } from '../../server/utils/leaks'
import { fetchBytesWithHost, fetchWithHost } from '../utils'
import { captainAt, cookieOf, dock, html, hostOf, json, setCookies, signOn, ticketFor } from './sea'
import { setupApp } from './setup'

/**
 * The capital's bay: the seeded port Calmcove, with no host of its own, in
 * the path of the sea's root domain, `leaking.fyi/calmcove`, where the `path`
 * resolver finds it. `fetchWithHost` takes a place, a host with the bay's
 * prefix, and requests paths below it.
 */
const APEX = 'leaking.fyi'
const BAY = 'leaking.fyi/calmcove'
const SALTWICK = 'saltwick.leaking.fyi'

function canonicalOf(page: string): string | null {
  return /<link rel="canonical" href="([^"]*)"/.exec(page)?.[1] ?? null
}

describe('the capital\'s bay', async () => {
  await setupApp()

  it('is the port\'s place under leaking.fyi', () => {
    expect(hostOf('calmcove')).toBe(BAY)
  })

  it('is found by the path resolver, with the prefix on its resolution and the path below it', async () => {
    const res = await fetchWithHost('/__tenancy', BAY)
    expect(res.status).toBe(200)
    const { tenancy } = JSON.parse(res.body) as { tenancy: Record<string, unknown> }
    expect(tenancy).toEqual({ state: 'tenant', tenantId: 'calmcove', host: APEX, resolver: 'path', rootDomain: APEX, pathPrefix: '/calmcove' })
  })

  it('serves its quay in English below its prefix, with links that stay below it and one back to the chart', async () => {
    for (const path of ['/calmcove', '/calmcove/']) {
      const res = await fetchWithHost(path, APEX, html)
      expect(res.status, path).toBe(200)
      expect(res.body).toContain('<title>Calmcove · leaking.fyi</title>')
    }
    const res = await fetchWithHost('/', BAY, html)
    expect(res.body).toMatch(/<html[^>]* lang="en"/)
    expect(res.body).toMatch(/<html[^>]* data-port="calmcove"/)
    expect(readRenderMark(res.body)?.host).toBe(BAY)
    expect(res.body).toContain('href="http://leaking.fyi/"')
    // The page's payload and its own fetches are below the prefix; build assets are not.
    expect(res.body).toContain('/calmcove/_payload.json')
    expect(res.body).toMatch(/src="\/_nuxt\//)
    // As its sitemap lists it: no trailing slash below the root of the origin.
    expect(canonicalOf(res.body)).toBe('https://leaking.fyi/calmcove')
    expect(res.body).toContain('<meta property="og:url" content="https://leaking.fyi/calmcove">')
    const market = await fetchWithHost('/market', BAY, html)
    expect(canonicalOf(market.body)).toBe('https://leaking.fyi/calmcove/market')
  })

  it('keeps the apex\'s chart its own: the apex\'s pages are no port\'s', async () => {
    const res = await fetchWithHost('/', APEX, html)
    expect(res.status).toBe(200)
    expect(readRenderMark(res.body)?.host).toBe(APEX)
    expect(res.body).not.toMatch(/<html[^>]* data-port=/)
    expect(res.body).toContain('href="http://leaking.fyi/calmcove"')
    expect(res.body).toContain('data-testid="bay-port"')
    expect(res.body).toContain('data-testid="sea-map-capital"')
  })

  it('keeps one cache entry of the quay per prefix, apart from the apex\'s on the same host', async () => {
    const marks = []
    for (const place of [APEX, BAY, APEX, BAY]) {
      const res = await fetchWithHost('/', place, html)
      expect(res.status).toBe(200)
      expect(String(res.headers.vary)).toMatch(/\bhost\b/i)
      // The prefix is an internal header of the module's cache key, never in `Vary`.
      expect(String(res.headers.vary)).not.toMatch(/x-nuxt-tenancy-path/i)
      marks.push(readRenderMark(res.body)!)
    }
    expect(marks.map(mark => mark.host)).toEqual([APEX, BAY, APEX, BAY])
    // The second request of each is answered from its own entry.
    expect(marks[2]!.at).toBe(marks[0]!.at)
    expect(marks[3]!.at).toBe(marks[1]!.at)
  })

  describe('ports away from home', () => {
    it('sends a seeded port\'s pages named in the path to its own host, path and query kept', async () => {
      for (const [path, location] of [
        ['/saltwick', 'http://saltwick.leaking.fyi/'],
        ['/saltwick/market?from=chart', 'http://saltwick.leaking.fyi/market?from=chart'],
        ['/farisle/', 'https://farisle.tberk.com/'],
      ]) {
        const res = await fetchWithHost(path!, APEX, html)
        expect(res.status, path).toBe(302)
        expect(res.headers.location, path).toBe(location)
        expect(String(res.headers.vary)).toMatch(/\baccept\b/i)
      }
    })

    it('sends the bay\'s pages on its subdomain and on www to the bay', async () => {
      for (const [path, host] of [['/', 'calmcove.leaking.fyi'], ['/market?x=1', 'calmcove.leaking.fyi'], ['/calmcove/market', 'www.leaking.fyi']]) {
        const res = await fetchWithHost(path!, host!, html)
        expect(res.status, `${host}${path}`).toBe(302)
        expect(res.headers.location).toBe(`http://leaking.fyi/calmcove${path!.replace('/calmcove', '')}`)
      }
    })

    it('refuses everything else there, so no captain is served away from home', async () => {
      for (const [path, host] of [['/api/captain', 'calmcove.leaking.fyi'], ['/calmcove/api/captain', 'www.leaking.fyi'], ['/saltwick/api/captain', APEX], ['/saltwick/__tenancy', APEX]]) {
        const res = await fetchWithHost(path!, host!, { accept: 'application/json' })
        expect(res.status, `${host}${path}`).toBe(404)
      }
      const post = await fetchWithHost('/api/captain', 'calmcove.leaking.fyi', { ...json, accept: 'text/html' }, { method: 'POST', body: JSON.stringify({ name: 'Salty Gull' }) })
      expect(post.status).toBe(404)
      expect(setCookies(post)).toEqual([])
    })

    it('leaves a founded port\'s name in the path to the apex, which has no such page', async () => {
      const res = await fetchWithHost('/mistholm', APEX, html)
      expect(res.status).toBe(404)
      expect(res.headers.location).toBeUndefined()
    })
  })

  it('signs a captain on with a __Secure- cookie scoped to its prefix, which no other place takes', async () => {
    const res = await fetchWithHost('/api/captain', BAY, json, { method: 'POST', body: JSON.stringify({ name: 'Keen Eel' }) })
    expect(res.status).toBe(201)
    const [header] = setCookies(res)
    expect(header).toMatch(/^__Secure-captain=/)
    expect(header).toMatch(/; Path=\/calmcove(;|$)/)
    expect(header).toMatch(/; Secure/)
    expect(header).toMatch(/; HttpOnly/)
    expect(header).toMatch(/; SameSite=Lax/)
    expect(header).not.toMatch(/; Domain=/i)
    const cookie = cookieOf(res)

    expect(await captainAt(BAY, cookie)).toMatchObject({ name: 'Keen Eel', port: 'calmcove' })
    // The apex has no captains, and the bay's alias places and other ports refuse it.
    expect((await fetchWithHost('/api/captain', APEX, { cookie })).status).toBe(404)
    expect((await fetchWithHost('/api/captain', 'calmcove.leaking.fyi', { cookie })).status).toBe(404)
    expect(await captainAt(SALTWICK, cookie)).toBeNull()
    // Saltwick's own cookie is refused in the bay, though it names a captain of the sea.
    expect(await captainAt(BAY, await signOn(SALTWICK))).toBeNull()
  })

  it('is sailed into from a subdomain port and out again, with tickets bound to the host and the prefix', async () => {
    const atSaltwick = await signOn(SALTWICK)
    const voyage = await fetchWithHost('/api/voyage', SALTWICK, { ...json, cookie: atSaltwick }, { method: 'POST', body: JSON.stringify({ to: 'calmcove' }) })
    expect(voyage.status).toBe(201)
    const url = new URL((JSON.parse(voyage.body) as VoyageResponse).url)
    expect(url.origin).toBe('http://leaking.fyi')
    expect(url.pathname).toBe('/calmcove/dock')
    const ticket = url.searchParams.get('ticket')!

    // The apex has no `/dock`, and the ticket names the bay's place, not another port's.
    expect((await dock(APEX, ticket)).status).toBe(404)
    const elsewhere = await dock(SALTWICK, ticket)
    expect(elsewhere.status).toBe(303)
    expect(String(elsewhere.headers.location)).toContain('reason=elsewhere')

    const docked = await dock(BAY, ticket)
    expect(docked.status).toBe(303)
    // The redirect to the quay stays below the prefix.
    expect(docked.headers.location).toBe('/calmcove/')
    const [header] = setCookies(docked)
    expect(header).toMatch(/^__Secure-captain=.*; Path=\/calmcove;/)
    const inBay = cookieOf(docked)
    const there = await captainAt(BAY, inBay)
    expect(there).toMatchObject({ port: 'calmcove', voyage: null })

    // A replayed ticket is turned away, to the bay's own page.
    const replayed = await dock(BAY, ticket)
    expect(replayed.status).toBe(303)
    expect(String(replayed.headers.location)).toMatch(/^\/calmcove\/turned-away\?reason=used/)

    // The market renders on the server below the prefix, fetched as the bay.
    const market = await fetchWithHost('/market', BAY, { ...html, cookie: inBay })
    expect(market.status).toBe(200)
    expect(market.body).toContain('data-market-board')

    const out = await ticketFor(BAY, inBay, 'saltwick')
    const home = await dock(SALTWICK, out)
    expect(home.status).toBe(303)
    expect(home.headers.location).toBe('/')
    expect(await captainAt(SALTWICK, cookieOf(home))).toMatchObject({ port: 'saltwick', voyages: there!.voyages + 1 })
  })

  it('names its prefix in its canonical URL, sitemap, robots.txt and social image, and the apex names its sitemap', async () => {
    const sitemap = await fetchWithHost('/sitemap.xml', BAY)
    expect(sitemap.status).toBe(200)
    expect(readSitemapLocs(sitemap.body)).toEqual(['https://leaking.fyi/calmcove'])

    const robots = await fetchWithHost('/robots.txt', BAY)
    expect(readRobotsSitemaps(robots.body)).toEqual(['https://leaking.fyi/calmcove/sitemap.xml'])

    // Crawlers read robots.txt at the root of a host only: the apex's names the bay's sitemap.
    for (const host of [APEX, 'www.leaking.fyi']) {
      const apexRobots = await fetchWithHost('/robots.txt', host)
      expect(readRobotsSitemaps(apexRobots.body), host).toEqual(['https://leaking.fyi/sitemap.xml', 'https://leaking.fyi/calmcove/sitemap.xml'])
    }
    // And the apex's sitemap lists none of the bay's pages.
    const apexSitemap = await fetchWithHost('/sitemap.xml', APEX)
    expect(readSitemapLocs(apexSitemap.body).filter(loc => loc.includes('/calmcove'))).toEqual([])

    const page = await fetchWithHost('/', BAY, html)
    const image = new URL(readOgImage(page.body)!)
    expect(image.host).toBe(APEX)
    // Below the prefix once: nuxt-og-image writes it twice, which the app undoes.
    expect(image.pathname).toMatch(/^\/calmcove\/_og\//)
    const png = await fetchBytesWithHost(`${image.pathname}${image.search}`, APEX)
    expect(png.status).toBe(200)
    expect(png.headers['content-type']).toBe('image/png')
    // The same image's path on the apex is the apex's own image.
    const apexImage = await fetchBytesWithHost(`${image.pathname.slice('/calmcove'.length)}${image.search}`, APEX)
    expect(apexImage.status).toBe(200)
    expect(apexImage.body.equals(png.body)).toBe(false)
  })

  it('passes the leak report below its prefix, its cookie refused by the apex and its alias places', async () => {
    const res = await fetchWithHost('/api/leaks', BAY)
    const report = JSON.parse(res.body) as HostLeakReport
    expect(report.host).toBe(BAY)
    expect(report.checks.map(check => [check.id, check.status])).toEqual([
      ['cache', 'pass'],
      ['payload', 'pass'],
      ['cookie', 'pass'],
      ['ledger', 'pass'],
      ['sitemap', 'pass'],
      ['image', 'pass'],
    ])
    expect(report.checks.find(check => check.id === 'cookie')!.detail).toMatch(/^__Secure-captain is host-only with Path=\/calmcove, HttpOnly, SameSite=Lax and Secure/)
  })

  it('is checked by the leak run across the sea, and the apex\'s robots.txt check names its sitemap', async () => {
    const res = await fetchWithHost('/api/leaks/sea', APEX)
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
    const hosts = summary.latest!.hosts.map(report => report.host)
    expect(hosts).toContain(BAY)
    expect(hosts).not.toContain('calmcove.leaking.fyi')
    const apex = summary.latest!.hosts.find(report => report.host === APEX)!
    expect(apex.checks.find(check => check.id === 'sitemap')!.detail).toContain('and those of leaking.fyi/calmcove')
  })
})
