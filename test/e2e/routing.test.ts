import { describe, expect, it } from 'vitest'
import type { VoyageResponse } from '../../shared/types/captains'
import type { FoundingResponse } from '../../shared/types/harbour-office'
import { freeAnchorages } from '../../shared/utils/harbour-office'
import { readCanonical, readOgImage, readSitemapLocs, readTideMark } from '../../server/utils/leaks'
import { seededPorts } from '../../server/data/sea'
import { fetchWithHost } from '../utils'
import { captainAt, cookieOf, dock, html, json, requestTicket, signOn } from './sea'
import { setupApp } from './setup'

// Build `local` first so it compiles in parallel with the `standard` build used by other suites.
for (const build of ['local', 'standard'] as const) {
  const local = build === 'local'
  const root = local ? 'localhost:3000' : 'leaking.fyi'
  const scheme = local ? 'http' : 'https'
  const calmcove = `calmcove.${root}`
  const saltwick = `saltwick.${root}`

  describe(`host routing on ${root}`, async () => {
    await setupApp({ build })

    it('publishes canonical XML and signed image URLs with this deployment’s scheme and port', async () => {
      for (const [host, site] of [[`www.${root}`, root], [calmcove, calmcove], [saltwick, saltwick]] as const) {
        const [page, xml] = await Promise.all([fetchWithHost('/', host, html), fetchWithHost('/sitemap.xml', host)])
        const origin = `${scheme}://${site}`
        expect(readCanonical(page.body)).toBe(`${origin}/`)
        expect(xml.headers['cache-control']).toContain('no-store')
        const paths = site === root ? ['/', '/captains', '/found', '/how-it-works', '/leaks'] : ['/', '/tides']
        expect(readSitemapLocs(xml.body).sort()).toEqual(paths.map(path => origin + path))
        const image = new URL(readOgImage(page.body)!)
        expect(image.origin).toBe(origin)
        expect((await fetchWithHost(image.pathname, site)).headers['content-type']).toBe('image/png')
      }
    })

    it('links the chart to an apex-only tour with live examples on this build', async () => {
      const chart = await fetchWithHost('/', root, html)
      expect(chart.body).toContain('href="/how-it-works"')
      const tour = await fetchWithHost('/how-it-works', root, html)
      expect(tour.status).toBe(200)
      expect(readCanonical(tour.body)).toBe(`${scheme}://${root}/how-it-works`)
      const links = [...tour.body.matchAll(/<a\s[^>]*href="([^"]+)"/g)].map(match => match[1])
      const operator = `harbourmaster.${root}`
      const island = local ? `farisle.${root}` : 'farisle.tberk.com'
      if (local)
        expect(tour.body).not.toContain('farisle.tberk.com')

      async function follow(host: string, path: string, status = 200) {
        const href = host === root ? path : `${scheme}://${host}${path}`
        expect(links).toContain(href)
        const res = await fetchWithHost(path, host, html)
        expect(res.status, href).toBe(status)
        return res.body
      }

      for (const [id, host, lang] of [
        ['saltwick', saltwick, 'en'], ['gullhaven', `gullhaven.${root}`, 'nl'],
        ['calmcove', calmcove, 'en'], ['farisle', island, 'en'],
      ] as const) {
        const quay = await follow(host, '/')
        expect(quay).toContain(`data-port="${id}"`)
        expect(quay).toContain(`lang="${lang}"`)
      }
      expect(await follow(operator, '/')).toContain('Harbour authority')
      await follow(calmcove, '/market')
      await follow(root, '/found')
      await follow(root, '/tides', 404)
      for (const host of [operator, saltwick, calmcove, island])
        expect((await fetchWithHost('/how-it-works', host, html)).status, host).toBe(404)

      const reports = [[saltwick, 'saltwick'], [`gullhaven.${root}`, 'gullhaven'], [island, 'farisle']] as const
      const hosts = local ? reports : [...reports, [`farisle.${root}`, 'farisle'] as const]
      const ids = new Set<string>()
      for (const [host, port] of hosts) {
        const mark = readTideMark('/tides', await follow(host, '/tides'))
        expect(mark).toMatchObject({ host, port, id: expect.any(String) })
        expect(readTideMark('/tides', await follow(host, '/tides'))).toEqual(mark)
        ids.add(mark!.id)
      }
      expect(ids.size).toBe(hosts.length)
    })

    it('serves Calmcove on its own host with a host-only session', async () => {
      const quay = await fetchWithHost('/', calmcove, html)
      expect(quay.status).toBe(200)
      expect(quay.body).toContain('data-port="calmcove"')
      const atSaltwick = await signOn(saltwick)
      const voyage = await requestTicket(saltwick, atSaltwick, 'calmcove')
      const url = new URL((JSON.parse(voyage.body) as VoyageResponse).url)
      expect(url.origin + url.pathname).toBe(`${scheme}://${calmcove}/dock`)
      const arrival = await dock(calmcove, url.searchParams.get('ticket')!)
      expect(arrival.headers.location).toBe('/')
      const cookie = cookieOf(arrival)
      expect(cookie.startsWith(local ? 'captain=' : '__Host-captain=')).toBe(true)
      expect(await captainAt(calmcove, cookie)).toMatchObject({ port: 'calmcove' })
      expect(await captainAt(saltwick, cookie)).toBeNull()
      const market = await fetchWithHost('/market', calmcove, { ...html, cookie })
      expect(market.body).toContain('data-market-board')
    })

    it.each([root, `www.${root}`])('moves only old documents on %s and drops queries', async (host) => {
      for (const method of ['GET', 'HEAD']) {
        for (const path of ['', '/', '/market', '/market/']) {
          const moved = await fetchWithHost(`/calmcove${path}?from=chart`, host, html, { method })
          expect(moved.status).toBe(302)
          expect(moved.headers.location).toBe(`${scheme}://${calmcove}${path.startsWith('/market') ? '/market' : '/'}`)
          expect(moved.headers['cache-control']).toContain('no-store')
          expect(moved.headers['set-cookie']?.[0]).toContain('Max-Age=0; Path=/calmcove')
        }
      }
      for (const path of ['/market//', '/market/?ticket=old', '/api/market', '/__tenancy', '/_payload.json', '/market/_payload.json', '/missing', '/dock?ticket=old', '/harbour-master?ticket=old', '/?ticket=old']) {
        const denied = await fetchWithHost(`/calmcove${path}`, host, html)
        expect(denied.status, path).toBe(404)
        expect(denied.headers.location).toBeUndefined()
        expect(denied.body).not.toContain('ticket=old')
      }
      for (const path of ['', '/market', '/market/', '/api/captain']) {
        const res = await fetchWithHost(`/calmcove${path}`, host, html, { method: 'POST' })
        expect(res.status).toBe(404)
      }
      for (const accept of ['*/*', 'application/json', 'text/html;q=0']) {
        for (const path of ['/calmcove', '/calmcove/market/'])
          expect((await fetchWithHost(path, host, { accept })).status).toBe(404)
      }
      expect((await fetchWithHost('/saltwick', host, html)).status).toBe(404)
    })

    it('keeps links and lookups on this deployment', async () => {
      const chart = await fetchWithHost('/', root, html)
      const island = local ? 'http://farisle.localhost:3000/' : 'https://farisle.tberk.com/'
      for (const url of [island, `${scheme}://${calmcove}/`, `${scheme}://${saltwick}/`])
        expect(chart.body).toContain(`href="${url}"`)
      if (local)
        expect(chart.body).not.toContain('farisle.tberk.com')
      const name = 'mistholm'
      const host = `${name}.${root}`
      expect((await fetchWithHost('/', host, html)).status).toBe(404)
      const body = JSON.stringify({
        name, chart: freeAnchorages(seededPorts.map(port => port.public.chart), [])[0],
        produces: ['wool', 'iron'], wants: ['salt', 'fish'], flag: '#0e7490', language: 'en', fee: 3,
      })
      const res = await fetchWithHost('/api/harbour-office', root, json, { method: 'POST', body })
      expect(res.status).toBe(201)
      const { port, url } = JSON.parse(res.body) as FoundingResponse
      expect(url).toMatch(`${scheme}://${host}/harbour-master?ticket=`)
      const address = await fetchWithHost('/__tenancy', host)
      expect(JSON.parse(address.body).tenancy).toMatchObject({ tenantId: port.id, isPrimary: true, source: 'lookup' })
      const foreign = local ? ['leaking.fyi', 'farisle.tberk.com', 'mistholm.leaking.fyi'] : ['localhost', 'mistholm.localhost']
      for (const other of foreign)
        expect((await fetchWithHost('/api/ports', other)).status).toBe(404)
    })

    it('blocks gameplay on unknown hosts and leaves the health check available', async () => {
      const host = `nowhere.${root}`
      for (const path of ['/', '/robots.txt', '/sitemap.xml', '/api/today', '/api/ports', '/api/market', '/api/operator', '/api/leaks', '/__tenancy']) {
        const res = await fetchWithHost(path, host, html)
        expect(res.status, path).toBe(404)
        expect(res.headers['cache-control'], path).toContain('no-store')
        expect(res.body).not.toContain('data-chart-port=')
      }
      for (const path of ['/api/captain', '/api/voyage', '/api/harbour-office'])
        expect((await fetchWithHost(path, host, json, { method: 'POST', body: '{}' })).status).toBe(404)
      expect((await fetchWithHost('/healthz', host)).status).toBe(200)
      const override = await fetchWithHost('/__tenancy/override?host=calmcove.localhost', root)
      expect(override.status).toBe(404)
      expect(override.headers['set-cookie']).toBeUndefined()
    })
  })
}
