import { describe, expect, it } from 'vitest'
import type { VoyageResponse } from '../../shared/types/captains'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import { readOgImage, readRobotsSitemaps, readSitemapLocs } from '../../server/utils/leaks'
import { fetchBytesWithHost, fetchWithHost } from '../utils'
import { captainAt, cookieOf, dock, html, hostOf, json, setCookies, signOn, ticketFor } from './sea'
import { setupApp } from './setup'

/**
 * The far island: the seeded port Farisle, on a domain of its own outside the
 * sea's root domain. The `customDomain` resolver finds it on
 * `farisle.tberk.com`; on `farisle.leaking.fyi` the `subdomain` resolver
 * finds it too, and the production build sends its pages on to its domain.
 */
const ISLAND = 'farisle.tberk.com'
const ISLAND_SUBDOMAIN = 'farisle.leaking.fyi'
const SALTWICK = 'saltwick.leaking.fyi'

function canonicalOf(page: string): string | null {
  return /<link rel="canonical" href="([^"]*)"/.exec(page)?.[1] ?? null
}

describe('the far island', async () => {
  // Test builds do not take `$production` from `nuxt.config.ts`, where
  // production builds send the island's pages on to its domain: as there.
  await setupApp({ tenancy: { redirectToPrimaryHost: true } })

  it('is reached on its own domain from the sea\'s root domain', () => {
    expect(hostOf('farisle')).toBe(ISLAND)
  })

  it('is found by the customDomain resolver on its domain, which names no root domain', async () => {
    const res = await fetchWithHost('/__tenancy', ISLAND)
    expect(res.status).toBe(200)
    const { tenancy } = JSON.parse(res.body) as { tenancy: Record<string, unknown> }
    expect(tenancy).toMatchObject({ state: 'tenant', tenantId: 'farisle', host: ISLAND, resolver: 'customDomain' })
    expect(tenancy).not.toHaveProperty('rootDomain')
  })

  it('serves its quay in English on its domain, linking back to the chart on leaking.fyi', async () => {
    const res = await fetchWithHost('/', ISLAND, html)
    expect(res.status).toBe(200)
    expect(res.body).toContain('<title>Farisle · leaking.fyi</title>')
    expect(res.body).toMatch(/<html[^>]* lang="en"/)
    expect(res.body).toMatch(/<html[^>]* data-port="farisle"/)
    expect(res.body).toContain(`data-rendered-host="${ISLAND}"`)
    expect(res.body).toContain('href="http://leaking.fyi/"')
  })

  it('names its domain in its canonical URL, sitemap, robots.txt and social image', async () => {
    const page = await fetchWithHost('/', ISLAND, html)
    expect(canonicalOf(page.body)).toBe(`https://${ISLAND}/`)

    const sitemap = await fetchWithHost('/sitemap.xml', ISLAND)
    expect(sitemap.status).toBe(200)
    expect(readSitemapLocs(sitemap.body)).toEqual([`https://${ISLAND}/`])

    const robots = await fetchWithHost('/robots.txt', ISLAND)
    expect(readRobotsSitemaps(robots.body)).toEqual([`https://${ISLAND}/sitemap.xml`])
    expect(robots.body).not.toMatch(/^Disallow:\s*\/\s*$/m)

    const image = new URL(readOgImage(page.body)!)
    expect(image.host).toBe(ISLAND)
    const png = await fetchBytesWithHost(`${image.pathname}${image.search}`, ISLAND)
    expect(png.status).toBe(200)
    expect(png.headers['content-type']).toBe('image/png')
  })

  it('sends a page requested on its subdomain to its domain, path and query kept', async () => {
    for (const path of ['/', '/market', '/no-such-page?from=chart']) {
      const res = await fetchWithHost(path, ISLAND_SUBDOMAIN, html)
      expect(res.status, path).toBe(302)
      expect(res.headers.location).toBe(`https://${ISLAND}${path}`)
      expect(String(res.headers.vary)).toMatch(/\baccept\b/i)
    }
  })

  it('answers API calls on its subdomain without sending them on', async () => {
    const tenancy = await fetchWithHost('/__tenancy', ISLAND_SUBDOMAIN)
    expect(tenancy.status).toBe(200)
    expect(JSON.parse(tenancy.body).tenancy).toMatchObject({ state: 'tenant', tenantId: 'farisle', resolver: 'subdomain', rootDomain: 'leaking.fyi' })

    // As the browser's `$fetch` asks: JSON, not HTML.
    const captain = await fetchWithHost('/api/captain', ISLAND_SUBDOMAIN, { accept: 'application/json' })
    expect(captain.status).toBe(200)
    expect(JSON.parse(captain.body)).toEqual({ captain: null })
    expect(String(captain.headers.vary)).toMatch(/\baccept\b/i)

    // A post is never sent on, whatever it accepts.
    const signOnThere = await fetchWithHost('/api/captain', ISLAND_SUBDOMAIN, { ...json, accept: 'text/html' }, { method: 'POST', body: '{}' })
    expect(signOnThere.status).toBe(400)
  })

  it('does not send pages of the other ports anywhere', async () => {
    const res = await fetchWithHost('/', SALTWICK, html)
    expect(res.status).toBe(200)
    expect(res.headers.location).toBeUndefined()
  })

  it('is sailed to from a leaking.fyi port and back, with a __Host- cookie of its own', async () => {
    const atSaltwick = await signOn(SALTWICK)

    const voyage = await fetchWithHost('/api/voyage', SALTWICK, { ...json, cookie: atSaltwick }, { method: 'POST', body: JSON.stringify({ to: 'farisle' }) })
    expect(voyage.status).toBe(201)
    const url = new URL((JSON.parse(voyage.body) as VoyageResponse).url)
    expect(url.origin).toBe(`https://${ISLAND}`)
    expect(url.pathname).toBe('/dock')

    // The ticket is bound to the island's domain: its subdomain turns it away.
    const ticket = url.searchParams.get('ticket')!
    const elsewhere = await dock(ISLAND_SUBDOMAIN, ticket)
    expect(elsewhere.status).toBe(303)
    expect(String(elsewhere.headers.location)).toContain('reason=elsewhere')

    const docked = await dock(ISLAND, ticket)
    expect(docked.status).toBe(303)
    expect(docked.headers.location).toBe('/')
    const [header] = setCookies(docked)
    expect(header).toMatch(/^__Host-captain=/)
    expect(header).toMatch(/; Path=\//)
    expect(header).toMatch(/; Secure/)
    expect(header).toMatch(/; HttpOnly/)
    expect(header).not.toMatch(/; Domain=/i)
    const atIsland = cookieOf(docked)

    const there = await captainAt(ISLAND, atIsland)
    expect(there).toMatchObject({ port: 'farisle', voyage: null })
    // The island's cookie is its own: its subdomain and the port it came from refuse it.
    expect(await captainAt(ISLAND_SUBDOMAIN, atIsland)).toBeNull()
    expect(await captainAt(SALTWICK, atIsland)).toBeNull()

    const back = await ticketFor(ISLAND, atIsland, 'saltwick')
    const home = await dock(SALTWICK, back)
    expect(home.status).toBe(303)
    expect(await captainAt(SALTWICK, cookieOf(home))).toMatchObject({ port: 'saltwick', voyage: null, voyages: there!.voyages + 1 })
  })

  it('links the chart\'s far island to its domain', async () => {
    const res = await fetchWithHost('/', 'leaking.fyi', html)
    expect(res.body).toContain(`href="https://${ISLAND}/"`)
    expect(res.body).toContain('data-testid="island-port"')
  })

  it('is reached on its subdomain under any other root domain, which its domain does not lead to', async () => {
    const res = await fetchWithHost('/', 'localhost', html)
    expect(res.body).toContain('href="http://farisle.localhost/"')
    expect(res.body).not.toContain(ISLAND_SUBDOMAIN)
  })

  it('passes the leak report on its domain, its cookie refused on its subdomain too', async () => {
    const res = await fetchWithHost('/api/leaks', ISLAND)
    const report = JSON.parse(res.body) as HostLeakReport
    expect(report.host).toBe(ISLAND)
    expect(report.checks.map(check => [check.id, check.status])).toEqual([
      ['cache', 'pass'],
      ['payload', 'pass'],
      ['cookie', 'pass'],
      ['ledger', 'pass'],
      ['sitemap', 'pass'],
      ['image', 'pass'],
    ])
    expect(report.checks.find(check => check.id === 'cookie')!.detail).toMatch(/^__Host-captain is host-only, HttpOnly, SameSite=Lax and Secure/)
  })

  it('is checked on its domain by the leak run across the sea', async () => {
    const res = await fetchWithHost('/api/leaks/sea', 'leaking.fyi')
    const summary = JSON.parse(res.body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
    const hosts = summary.latest!.hosts.map(report => report.host)
    expect(hosts).toContain(ISLAND)
    expect(hosts).not.toContain(ISLAND_SUBDOMAIN)
  })
})
