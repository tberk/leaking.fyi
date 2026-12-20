import { describe, expect, it } from 'vitest'
import type { VoyageResponse } from '../../shared/types/captains'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import { readCanonical, readOgImage, readRobotsSitemaps, readSitemapLocs } from '../../server/utils/leaks'
import { fetchWithHost } from '../utils'
import { captainAt, cookieOf, dock, html, hostOf, json, setCookies, signOn, ticketFor } from './sea'
import { setupApp } from './setup'

const ISLAND = 'farisle.tberk.com'
const ISLAND_SUBDOMAIN = 'farisle.leaking.fyi'
const SALTWICK = 'saltwick.leaking.fyi'

describe('the far island', async () => {
  await setupApp()

  it('is reached on its own domain from the sea\'s root domain', () => {
    expect(hostOf('farisle')).toBe(ISLAND)
  })

  it('has an exact static primary outside the root domain', async () => {
    const res = await fetchWithHost('/__tenancy', ISLAND)
    expect(res.status).toBe(200)
    const { tenancy } = JSON.parse(res.body) as { tenancy: Record<string, unknown> }
    expect(tenancy).toMatchObject({ state: 'tenant', tenantId: 'farisle', host: ISLAND, source: 'static', isPrimary: true, address: { domain: ISLAND } })
    expect(tenancy).not.toHaveProperty('rootDomain')
  })

  it('serves its quay in English on its domain, linking back to the chart on leaking.fyi', async () => {
    const res = await fetchWithHost('/', ISLAND, html)
    expect(res.status).toBe(200)
    expect(res.body).toContain('<title>Farisle · leaking.fyi</title>')
    expect(res.body).toMatch(/<html[^>]* lang="en"/)
    expect(res.body).toMatch(/<html[^>]* data-port="farisle"/)
    expect(res.body).toContain(`data-rendered-host="${ISLAND}"`)
    expect(res.body).toContain('href="https://leaking.fyi/"')
  })

  it('names its domain in its canonical URL, sitemap, robots.txt and social image', async () => {
    const page = await fetchWithHost('/', ISLAND, html)
    expect(readCanonical(page.body)).toBe(`https://${ISLAND}/`)

    const sitemap = await fetchWithHost('/sitemap.xml', ISLAND)
    expect(sitemap.status).toBe(200)
    expect(readSitemapLocs(sitemap.body)).toEqual([`https://${ISLAND}/`, `https://${ISLAND}/tides`])

    const robots = await fetchWithHost('/robots.txt', ISLAND)
    expect(readRobotsSitemaps(robots.body)).toEqual([`https://${ISLAND}/sitemap.xml`])
    expect(robots.body).not.toMatch(/^Disallow:\s*\/\s*$/m)

    const image = new URL(readOgImage(page.body)!)
    expect(image.host).toBe(ISLAND)
    const png = await fetchWithHost(`${image.pathname}${image.search}`, ISLAND)
    expect(png.status).toBe(200)
    expect(png.headers['content-type']).toBe('image/png')
  })

  it('publishes the primary origin even when the alias serves the response', async () => {
    const [page, tides, xml, robots] = await Promise.all([
      fetchWithHost('/', ISLAND_SUBDOMAIN),
      fetchWithHost('/tides', ISLAND_SUBDOMAIN, html),
      fetchWithHost('/sitemap.xml', ISLAND_SUBDOMAIN),
      fetchWithHost('/robots.txt', ISLAND_SUBDOMAIN),
    ])
    expect(readCanonical(page.body)).toBe(`https://${ISLAND}/`)
    expect(readCanonical(tides.body)).toBe(`https://${ISLAND}/tides`)
    expect(tides.headers['x-robots-tag']).toMatch(/^index, follow/)
    expect(xml.headers['cache-control']).toContain('no-store')
    expect(readSitemapLocs(xml.body)).toEqual([`https://${ISLAND}/`, `https://${ISLAND}/tides`])
    expect(readRobotsSitemaps(robots.body)).toEqual([`https://${ISLAND}/sitemap.xml`])
    const image = new URL(readOgImage(page.body)!)
    expect(image.origin).toBe(`https://${ISLAND}`)
    const path = image.pathname + image.search
    expect((await fetchWithHost(path, ISLAND)).status).toBe(200)
    expect((await fetchWithHost(path, ISLAND_SUBDOMAIN)).status).toBe(403)
  })

  it('moves only GET and HEAD documents, without copying the query', async () => {
    for (const method of ['GET', 'HEAD']) {
      for (const path of ['/', '/market', '/market/']) {
        const res = await fetchWithHost(`${path}?from=chart`, ISLAND_SUBDOMAIN, html, { method })
        expect(res.status).toBe(302)
        expect(res.headers.location).toBe(`https://${ISLAND}${path === '/' ? '/' : '/market'}`)
        expect(res.headers['cache-control']).toContain('no-store')
        expect(String(res.headers.vary)).toMatch(/accept/i)
      }
    }
    expect((await fetchWithHost('/missing', ISLAND_SUBDOMAIN, html)).status).toBe(404)
    for (const path of ['/?ticket=secret', '/market/?ticket=secret', '/market//', '/_payload.json', '/__tenancy', '/api/ports'])
      expect((await fetchWithHost(path, ISLAND_SUBDOMAIN, html)).headers.location).toBeUndefined()
    expect((await fetchWithHost('/market/', ISLAND_SUBDOMAIN, html, { method: 'POST' })).headers.location).toBeUndefined()
    expect((await fetchWithHost('/market/', ISLAND_SUBDOMAIN, { accept: 'text/html;q=0' })).headers.location).toBeUndefined()
    expect((await fetchWithHost('/', ISLAND_SUBDOMAIN, { accept: 'text/html;q=0' })).status).toBe(200)
  })

  it('answers API calls on its subdomain without sending them on', async () => {
    const tenancy = await fetchWithHost('/__tenancy', ISLAND_SUBDOMAIN)
    expect(tenancy.status).toBe(200)
    expect(JSON.parse(tenancy.body).tenancy).toMatchObject({ state: 'tenant', tenantId: 'farisle', source: 'static', isPrimary: false, rootDomain: 'leaking.fyi' })

    // As the browser's `$fetch` asks: JSON, not HTML.
    const captain = await fetchWithHost('/api/captain', ISLAND_SUBDOMAIN, { accept: 'application/json' })
    expect(captain.status).toBe(200)
    expect(JSON.parse(captain.body)).toEqual({ captain: null })

    // A post is never sent on, whatever it accepts.
    const signOnThere = await fetchWithHost('/api/captain', ISLAND_SUBDOMAIN, { ...json, accept: 'text/html' }, { method: 'POST', body: '{}' })
    expect(signOnThere.status).toBe(400)
  })

  it('keeps sessions and ticket handlers on the requested alias', async () => {
    const cookie = await signOn(ISLAND_SUBDOMAIN)
    expect(await captainAt(ISLAND_SUBDOMAIN, cookie)).toMatchObject({ port: 'farisle' })
    expect(await captainAt(ISLAND, cookie)).toBeNull()
    for (const path of ['/dock', '/harbour-master']) {
      const res = await fetchWithHost(`${path}?ticket=invalid`, ISLAND_SUBDOMAIN, html)
      expect(res.status).toBe(303)
      expect(res.headers.location).toMatch(/^\/turned-away\?reason=invalid/)
    }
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
    expect(hosts).toContain(ISLAND_SUBDOMAIN)
  })
})
