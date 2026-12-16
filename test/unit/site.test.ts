import { describe, expect, it } from 'vitest'
import type { Tenancy } from '#tenancy'
import { leakSiteOf } from '../../server/utils/sea-leaks'
import { hostSiteOf, siteOrigin } from '../../server/utils/site-config'
import { APEX_ONLY_PATHS, canonicalUrl, inSitemapOf, OPERATOR_SITE, PORT_ONLY_PATHS, portSite, withSinglePrefix } from '../../shared/utils/site'

describe('portSite', () => {
  it('names and describes a seeded port, which search engines may index', () => {
    expect(portSite('Saltwick')).toEqual({
      name: 'Saltwick',
      description: 'The port of Saltwick on leaking.fyi, a trading game in which every port is a tenant.',
    })
  })

  it('keeps a founded port out of search engines', () => {
    expect(portSite('Brackenholt', { founded: true })).toMatchObject({ name: 'Brackenholt', indexable: false })
  })
})

describe('inSitemapOf', () => {
  it('lists the pages with no scope on every host', () => {
    for (const side of ['apex', 'port', 'neither'] as const)
      expect(inSitemapOf(side, '/')).toBe(true)
  })

  it('lists the apex\'s pages on the apex only', () => {
    for (const path of APEX_ONLY_PATHS) {
      expect(inSitemapOf('apex', path)).toBe(true)
      expect(inSitemapOf('port', path)).toBe(false)
      expect(inSitemapOf('neither', path)).toBe(false)
    }
  })

  it('lists a port\'s pages on a port only, and the paths below them', () => {
    for (const path of PORT_ONLY_PATHS) {
      expect(inSitemapOf('port', path)).toBe(true)
      expect(inSitemapOf('apex', path)).toBe(false)
      expect(inSitemapOf('apex', `${path}/more`)).toBe(false)
      expect(inSitemapOf('neither', path)).toBe(false)
    }
  })

  it('does not take a path for a scoped one that only starts like it', () => {
    expect(inSitemapOf('port', '/foundry')).toBe(true)
    expect(inSitemapOf('apex', '/marketplace')).toBe(true)
  })
})

describe('hostSiteOf', () => {
  const apex: Tenancy = { state: 'apex', tenantId: null, host: 'leaking.fyi', rootDomain: 'leaking.fyi' }

  it('adds nothing on the apex, whose URL Nuxt Tenancy names', () => {
    expect(hostSiteOf(apex)).toBeNull()
  })

  it('names the root domain on www, so it points at the apex', () => {
    expect(hostSiteOf({ ...apex, host: 'www.leaking.fyi', subdomain: 'www' })).toEqual({ host: 'leaking.fyi' })
  })

  it('names the operator host and keeps it out of search engines, leaving its URL to Nuxt Tenancy', () => {
    expect(hostSiteOf({ ...apex, host: 'harbourmaster.leaking.fyi', subdomain: 'harbourmaster', reserved: true }))
      .toEqual({ ...OPERATOR_SITE, indexable: false })
  })

  it('keeps another reserved subdomain out of search engines', () => {
    expect(hostSiteOf({ ...apex, host: 'admin.leaking.fyi', subdomain: 'admin', reserved: true })).toEqual({ indexable: false })
  })

  it('names an unknown host itself, under a root domain or not, and keeps it out of search engines', () => {
    expect(hostSiteOf({ state: 'unknown', tenantId: null, host: 'nowhere.leaking.fyi', rootDomain: 'leaking.fyi', subdomain: 'nowhere', reason: 'no-match' }))
      .toEqual({ host: 'nowhere.leaking.fyi', indexable: false })
    expect(hostSiteOf({ state: 'unknown', tenantId: null, host: 'example.com', reason: 'no-match' })).toEqual({ host: 'example.com', indexable: false })
  })

  it('leaves a port, a request without a host and one without a resolution alone', () => {
    expect(hostSiteOf({ state: 'tenant', tenantId: 'saltwick', host: 'saltwick.leaking.fyi', resolver: 'subdomain', rootDomain: 'leaking.fyi', subdomain: 'saltwick' })).toBeNull()
    expect(hostSiteOf({ state: 'unknown', tenantId: null, host: null, reason: 'malformed-host' })).toBeNull()
    expect(hostSiteOf(null)).toBeNull()
  })
})

describe('siteOrigin', () => {
  const origin = (host: string, hostHeader: string | undefined, production = true, requestProtocol = 'http:') =>
    siteOrigin({ host, hostHeader, requestProtocol, production })

  it('is https in production, whatever the request reached the server with', () => {
    expect(origin('leaking.fyi', 'www.leaking.fyi')).toBe('https://leaking.fyi')
  })

  it('keeps the port of the Host header, unless it is a default one', () => {
    expect(origin('leaking.fyi', 'leaking.fyi:8443')).toBe('https://leaking.fyi:8443')
    expect(origin('leaking.fyi', 'leaking.fyi:443')).toBe('https://leaking.fyi')
    expect(origin('leaking.fyi', 'leaking.fyi:80')).toBe('https://leaking.fyi')
  })

  it('follows the request on a local host and in development', () => {
    expect(origin('localhost', 'www.localhost:3000')).toBe('http://localhost:3000')
    expect(origin('harbourmaster.localhost', 'harbourmaster.localhost:3000')).toBe('http://harbourmaster.localhost:3000')
    expect(origin('leaking.fyi', 'leaking.fyi', false)).toBe('http://leaking.fyi')
  })
})

describe('leakSiteOf', () => {
  it('names a port\'s own host, and compares its image with the apex\'s', () => {
    expect(leakSiteOf({ host: 'gullhaven.leaking.fyi', port: 'gullhaven' }, 'leaking.fyi', 'saltwick'))
      .toEqual({ host: 'gullhaven.leaking.fyi', side: 'port', compareHost: 'leaking.fyi', rootDomain: 'leaking.fyi', baySitemaps: [] })
  })

  it('names the far island\'s own domain, its site URL, on every host it answers on', () => {
    for (const host of ['farisle.tberk.com', 'farisle.leaking.fyi', 'farisle.localhost']) {
      expect(leakSiteOf({ host, port: 'farisle' }, 'leaking.fyi', 'saltwick'))
        .toEqual({ host: 'farisle.tberk.com', side: 'port', compareHost: 'leaking.fyi', rootDomain: 'leaking.fyi', baySitemaps: [] })
    }
  })

  it('names the apex on the apex and www, and compares their image with a port\'s', () => {
    for (const host of ['leaking.fyi', 'www.leaking.fyi']) {
      expect(leakSiteOf({ host, port: null }, 'leaking.fyi', 'saltwick'))
        .toEqual({ host: 'leaking.fyi', side: 'apex', compareHost: 'saltwick.leaking.fyi', rootDomain: 'leaking.fyi', baySitemaps: ['leaking.fyi/calmcove'] })
    }
  })

  it('names the operator host itself, on neither side', () => {
    expect(leakSiteOf({ host: 'harbourmaster.leaking.fyi', port: null }, 'leaking.fyi', 'saltwick'))
      .toEqual({ host: 'harbourmaster.leaking.fyi', side: 'neither', compareHost: 'leaking.fyi', rootDomain: 'leaking.fyi', baySitemaps: [] })
  })

  it('names the bay\'s place, below its prefix, and compares its image with the apex\'s, whose host it shares', () => {
    expect(leakSiteOf({ host: 'leaking.fyi/calmcove', port: 'calmcove' }, 'leaking.fyi', 'saltwick'))
      .toEqual({ host: 'leaking.fyi/calmcove', side: 'port', compareHost: 'leaking.fyi', rootDomain: 'leaking.fyi', baySitemaps: [] })
  })

  it('compares the apex\'s image with the bay\'s, below its prefix, when the bay is the port compared', () => {
    expect(leakSiteOf({ host: 'leaking.fyi', port: null }, 'leaking.fyi', 'calmcove').compareHost).toBe('leaking.fyi/calmcove')
  })
})

describe('withSinglePrefix', () => {
  it('drops a prefix written twice', () => {
    expect(withSinglePrefix('https://leaking.fyi/calmcove/calmcove/_og/d/x.png?a=1', '/calmcove')).toBe('https://leaking.fyi/calmcove/_og/d/x.png?a=1')
    expect(withSinglePrefix('https://leaking.fyi/calmcove/calmcove', '/calmcove')).toBe('https://leaking.fyi/calmcove')
  })

  it('leaves a URL with the prefix once, or none, as it is', () => {
    for (const url of ['https://leaking.fyi/calmcove/_og/d/x.png', 'https://leaking.fyi/_og/d/x.png', 'https://leaking.fyi/calmcove/calmcovex/x.png', 'not a url'])
      expect(withSinglePrefix(url, '/calmcove')).toBe(url)
  })
})

describe('canonicalUrl', () => {
  it('drops a trailing slash below the root, as sitemaps list pages', () => {
    expect(canonicalUrl('https://leaking.fyi/calmcove/')).toBe('https://leaking.fyi/calmcove')
    expect(canonicalUrl('http://localhost:3000/calmcove/')).toBe('http://localhost:3000/calmcove')
  })

  it('keeps the root of a host, and a page without a trailing slash, as they are', () => {
    for (const url of ['https://saltwick.leaking.fyi/', 'https://leaking.fyi/calmcove/market', 'https://leaking.fyi/captains', 'not a url'])
      expect(canonicalUrl(url)).toBe(url)
  })
})
