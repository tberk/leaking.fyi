import { describe, expect, it } from 'vitest'
import type { HostLeakReport, SeaLeakSummary } from '../../shared/types/leaks'
import { seededPorts } from '../../server/data/sea'
import { readCanonical, readForeignSchemeLink, readOgImage, readRobotsSitemaps, readSitemapLocs } from '../../server/utils/leaks'
import { fetchBytesWithHost, fetchWithHost } from '../utils'
import { hostOf, html, json } from './sea'
import { APEX, foundPort } from './harbour'
import { setupApp } from './setup'

const WWW = `www.${APEX}`
const OPERATOR = `harbourmaster.${APEX}`
const seededHosts = seededPorts.map(port => hostOf(port.id))
/** Every robots.txt crawlers read on the apex names the apex's sitemap and the bay's. */
const apexSitemaps = [`https://${APEX}/sitemap.xml`, `https://${hostOf('calmcove')}/sitemap.xml`]

/**
 * The URL of the quay of a site: a host's root, or a place in the path
 * without the trailing slash, as its sitemap and its canonical link give it.
 */
const quayOf = (site: string) => site.includes('/') ? `https://${site}` : `https://${site}/`

/** The pages a sitemap lists, as `host`'s sitemap holds them. */
async function sitemapOf(host: string): Promise<string[]> {
  const res = await fetchWithHost('/sitemap.xml', host)
  expect(res.status, host).toBe(200)
  expect(res.headers['content-type']).toMatch(/^text\/xml/)
  expect(String(res.headers.vary)).toMatch(/\bhost\b/)
  return readSitemapLocs(res.body).sort()
}

async function robotsOf(host: string): Promise<string> {
  const res = await fetchWithHost('/robots.txt', host)
  expect(res.status, host).toBe(200)
  return res.body
}

/** Whether a `robots.txt` keeps every crawler out of every page. */
const disallowsAll = (robots: string) => /^Disallow:\s*\/\s*$/m.test(robots)

/** The content of a page's `<meta>` tag with `attribute` set to `key`. */
function metaOf(page: string, attribute: 'name' | 'property', key: string): string | null {
  const tag = [...page.matchAll(/<meta\s[^>]*>/g)].map(match => match[0]).find(item => item.includes(` ${attribute}="${key}"`))
  return tag ? /\scontent="([^"]*)"/.exec(tag)?.[1] ?? null : null
}

/** The social image `/` of `host` names, as a path and the host it is on. */
async function imageOf(host: string): Promise<{ url: URL, path: string }> {
  const page = await fetchWithHost('/', host, html)
  const image = readOgImage(page.body)
  expect(image, host).toBeTruthy()
  const url = new URL(image!)
  return { url, path: url.pathname + url.search }
}

/** The width and height a PNG's header gives. */
function pngSize(bytes: Buffer): { width: number, height: number } {
  expect(bytes.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]))
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
}

describe('site config per host', async () => {
  await setupApp()

  describe('the sitemap', () => {
    it('of the apex and www lists the apex\'s pages on the apex, and no port\'s', async () => {
      const pages = ['/', '/captains', '/found', '/leaks'].map(path => `https://${APEX}${path}`)
      expect(await sitemapOf(APEX)).toEqual(pages)
      expect(await sitemapOf(WWW)).toEqual(pages)
    })

    it.each(seededHosts)('of %s lists its own quay, and no page of the apex', async (host) => {
      expect(await sitemapOf(host)).toEqual([quayOf(host)])
    })

    it('of the operator host lists only its own page with no scope', async () => {
      expect(await sitemapOf(OPERATOR)).toEqual([`https://${OPERATOR}/`])
    })

    // Written apart from the list of scoped pages the sitemaps are filtered by:
    // a page that has a scope and is missing from that list would be listed
    // on a host that answers it 404.
    it.each([APEX, WWW, OPERATOR, ...seededHosts])('of %s lists only pages its host serves', async (host) => {
      for (const loc of await sitemapOf(host)) {
        const url = new URL(loc)
        expect((await fetchWithHost(url.pathname, url.host, html)).status, loc).toBe(200)
      }
    })
  })

  describe('robots.txt', () => {
    it('names the host\'s own sitemap on the apex and on every seeded port, and lets crawlers in', async () => {
      for (const host of [APEX, ...seededHosts]) {
        const robots = await robotsOf(host)
        expect(readRobotsSitemaps(robots), host).toEqual(host === APEX ? apexSitemaps : [`https://${host}/sitemap.xml`])
        expect(disallowsAll(robots), host).toBe(false)
      }
    })

    it('names the apex\'s sitemap and the bay\'s on www', async () => {
      expect(readRobotsSitemaps(await robotsOf(WWW))).toEqual(apexSitemaps)
    })

    it('keeps crawlers off the operator host', async () => {
      const robots = await robotsOf(OPERATOR)
      expect(disallowsAll(robots)).toBe(true)
      expect(readRobotsSitemaps(robots)).toEqual([])
    })
  })

  describe('the canonical URL', () => {
    it('names each host\'s own site, and www the apex\'s', async () => {
      for (const [host, site] of [[APEX, APEX], [WWW, APEX], [OPERATOR, OPERATOR], ...seededHosts.map(item => [item, item])] as const) {
        const page = (await fetchWithHost('/', host, html)).body
        expect(readCanonical(page), host).toBe(quayOf(site))
        expect(metaOf(page, 'property', 'og:url'), host).toBe(quayOf(site))
      }
      expect(readCanonical((await fetchWithHost('/captains', APEX, html)).body)).toBe(`https://${APEX}/captains`)
    })

    it('names the port and its description in the page\'s social card', async () => {
      const page = (await fetchWithHost('/', hostOf('gullhaven'), html)).body
      expect(metaOf(page, 'property', 'og:site_name')).toBe('Gullhaven')
      expect(metaOf(page, 'property', 'og:title')).toBe('Gullhaven')
      expect(metaOf(page, 'property', 'og:description')).toBe('The port of Gullhaven on leaking.fyi, a trading game in which every port is a tenant.')
      expect(metaOf(page, 'name', 'twitter:card')).toBe('summary_large_image')
    })

    // The leak report renders `/` in-process over plain HTTP, as these requests
    // are, and the cache hands that render to every visitor.
    it('shares its scheme with every link to the sea, in a render of a plain HTTP request and in its cached copy', async () => {
      for (const host of [APEX, WWW, ...seededHosts]) {
        for (let i = 0; i < 2; i++) {
          const page = (await fetchWithHost('/', host, html)).body
          expect(readCanonical(page), host).toMatch(/^https:/)
          expect(readForeignSchemeLink(page, APEX), host).toBeNull()
        }
      }
      expect((await fetchWithHost('/', APEX, html)).body).toContain(`href="https://${hostOf('saltwick')}/"`)
      expect((await fetchWithHost('/', hostOf('saltwick'), html)).body).toContain(`href="https://${APEX}/"`)
    })

    it('is not moved by X-Forwarded-Host, on the apex or on a port', async () => {
      const forged = { ...html, 'x-forwarded-host': 'evil.example' }
      expect(readCanonical((await fetchWithHost('/captains', APEX, forged)).body)).toBe(`https://${APEX}/captains`)
      expect(readCanonical((await fetchWithHost('/found', APEX, forged)).body)).toBe(`https://${APEX}/found`)
      expect(readCanonical((await fetchWithHost('/market', hostOf('tidemoor'), forged)).body)).toBe(`https://${hostOf('tidemoor')}/market`)
      expect(readRobotsSitemaps(await (await fetchWithHost('/robots.txt', APEX, { 'x-forwarded-host': 'evil.example' })).body))
        .toEqual(apexSitemaps)
    })
  })

  describe('search engines', () => {
    it('may index the apex and the seeded ports', async () => {
      for (const host of [APEX, ...seededHosts]) {
        const res = await fetchWithHost('/', host, html)
        expect(String(res.headers['x-robots-tag']), host).toMatch(/^index, follow/)
        expect(metaOf(res.body, 'name', 'robots'), host).toMatch(/^index, follow/)
      }
    })

    it('are kept off the pages that are for one captain or harbour master', async () => {
      for (const path of ['/market', '/dashboard']) {
        const res = await fetchWithHost(path, hostOf('saltwick'), html)
        expect(String(res.headers['x-robots-tag']), path).toMatch(/^noindex/)
        expect(metaOf(res.body, 'name', 'robots'), path).toMatch(/^noindex/)
      }
    })
  })

  describe('the social image', () => {
    it('names each host\'s site, and the apex\'s on www', async () => {
      for (const [host, site] of [[APEX, APEX], [WWW, APEX], [OPERATOR, OPERATOR], ...seededHosts.map(item => [item, item])] as const) {
        const { url } = await imageOf(host)
        const [origin, prefix = ''] = site.split(/(?=\/)/)
        expect(url.origin, host).toBe(`https://${origin}`)
        expect(url.pathname.startsWith(`${prefix}/_og/d/`), host).toBe(true)
        expect(url.pathname, host).toMatch(/\.png$/)
      }
    })

    it('is a 1200 × 600 PNG, the second request answered from the image cache', async () => {
      const host = hostOf('kelpford')
      const { path } = await imageOf(host)
      const first = await fetchBytesWithHost(path, host)
      expect(first.status).toBe(200)
      expect(first.headers['content-type']).toBe('image/png')
      expect(pngSize(first.body)).toEqual({ width: 1200, height: 600 })
      const second = await fetchBytesWithHost(path, host)
      expect(second.headers['x-og-cache']).toBe('HIT')
      expect(second.body.equals(first.body)).toBe(true)
    })

    it('is drawn from the site config of the host it is requested on, cached apart per host', async () => {
      const { path } = await imageOf(hostOf('brinmouth'))
      const own = await fetchBytesWithHost(path, hostOf('brinmouth'))
      const other = await fetchBytesWithHost(path, hostOf('foamwell'))
      expect(other.status).toBe(200)
      expect(other.headers['x-og-cache']).toBe('MISS')
      expect(other.body.equals(own.body)).toBe(false)
    })

    it('differs between ports, and from the apex\'s', async () => {
      const images = await Promise.all([APEX, ...seededHosts].map(async (host) => {
        // Fetched from the URL's own host: the bay's path already holds its prefix.
        const { url, path } = await imageOf(host)
        const image = await fetchBytesWithHost(path, url.host)
        expect(image.status, host).toBe(200)
        return image.body.toString('base64')
      }))
      expect(new Set(images).size).toBe(images.length)
    })

    it('is refused when its URL is not the one the page signed, or on a host whose site is another', async () => {
      const { path } = await imageOf(APEX)
      const tampered = path.replace(/(,|%2C)s_[^.]+/, '$1s_tampered')
      expect(tampered).not.toBe(path)
      expect((await fetchBytesWithHost(tampered, APEX)).status).toBe(403)
      // Unsigned, with a prop the page never set.
      expect((await fetchBytesWithHost('/_og/d/c_Sea,flag_~I2IxMWMxYw.png', APEX)).status).toBe(403)
      // www's site is the apex's, so its images are the apex's to draw.
      expect((await fetchBytesWithHost(path, WWW)).status).toBe(403)
    })
  })

  describe('a founded port', () => {
    let founded: Awaited<ReturnType<typeof foundPort>>

    it('keeps search engines out, in robots.txt and in its pages', async () => {
      founded = await foundPort({ flag: '#0e7490' })
      const robots = await robotsOf(founded.host)
      expect(disallowsAll(robots)).toBe(true)
      expect(readRobotsSitemaps(robots)).toEqual([])
      const res = await fetchWithHost('/', founded.host, html)
      expect(String(res.headers['x-robots-tag'])).toMatch(/^noindex/)
      expect(metaOf(res.body, 'name', 'robots')).toMatch(/^noindex/)
      // A seeded port next to it is still indexable.
      expect(disallowsAll(await robotsOf(hostOf('saltwick')))).toBe(false)
    })

    it('has a sitemap, a canonical URL and a social image of its own host', async () => {
      expect(await sitemapOf(founded.host)).toEqual([`https://${founded.host}/`])
      const page = (await fetchWithHost('/', founded.host, html)).body
      expect(readCanonical(page)).toBe(`https://${founded.host}/`)
      const name = founded.id[0]!.toUpperCase() + founded.id.slice(1)
      expect(metaOf(page, 'property', 'og:site_name')).toBe(name)
      const { url, path } = await imageOf(founded.host)
      expect(url.origin).toBe(`https://${founded.host}`)
      expect((await fetchBytesWithHost(path, founded.host)).status).toBe(200)
    })

    it('gets a new social image when its flag changes', async () => {
      const before = await imageOf(founded.host)
      const old = await fetchBytesWithHost(before.path, founded.host)
      const res = await fetchWithHost('/api/dashboard', founded.host, { ...json, cookie: founded.cookie }, {
        method: 'PATCH',
        body: JSON.stringify({ fee: 3, flag: '#be185d' }),
      })
      expect(res.status).toBe(200)
      const after = await imageOf(founded.host)
      expect(after.path).not.toBe(before.path)
      const image = await fetchBytesWithHost(after.path, founded.host)
      expect(image.status).toBe(200)
      expect(image.body.equals(old.body)).toBe(false)
    })

    it('passes the leak report, the sitemap and image checks included', async () => {
      const report = JSON.parse((await fetchWithHost('/api/leaks', founded.host)).body) as HostLeakReport
      expect(Object.fromEntries(report.checks.map(check => [check.id, check.status])))
        .toEqual({ cache: 'pass', payload: 'pass', cookie: 'pass', ledger: 'pass', sitemap: 'pass', image: 'pass' })
      expect(report.checks.find(check => check.id === 'sitemap')?.detail).toMatch(/robots\.txt names no sitemap\.$/)
    })
  })

  it('passes the sitemap, image and cache checks across the sea, its pages rendered by in-process requests', async () => {
    const summary = JSON.parse((await fetchWithHost('/api/leaks/sea', APEX)).body) as SeaLeakSummary
    expect(summary.latest?.passed).toBe(true)
    for (const report of summary.latest!.hosts) {
      for (const id of ['sitemap', 'image', 'cache'])
        expect(report.checks.find(check => check.id === id)?.status, `${id} on ${report.host}`).toBe('pass')
    }
  })
})
