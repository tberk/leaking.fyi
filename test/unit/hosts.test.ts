import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { BAY_PORTS, OPERATOR_SUBDOMAIN, PORT_DOMAINS, SEA_ROOT_DOMAIN, customDomainsOf, isBayPort, isLoopbackHost, isOperatorHost, originFor, placeOf, placeOfUrl, portAliasPlaces, portBase, portDomainOf, portHost, portOrigin, portPathPrefix, portPlace, rootDomainOf, schemeFor, splitPlace, strayPortBase } from '../../shared/utils/hosts'
import { PORT_LANGUAGES } from '../../shared/utils/languages'
import { PORT_NAME_HEADS, PORT_NAME_TAILS, isPortName } from '../../shared/utils/port-names'

describe('rootDomainOf', () => {
  it('takes the root domain of the apex from its resolution', () => {
    expect(rootDomainOf({ state: 'apex', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
  })

  it('takes the root domain of a port from its resolution', () => {
    expect(rootDomainOf({ state: 'tenant', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
    expect(rootDomainOf({ state: 'tenant', rootDomain: 'localhost' })).toBe('localhost')
  })

  it('takes the sea\'s root domain for a port on a domain of its own', () => {
    expect(rootDomainOf({ state: 'tenant', host: 'farisle.tberk.com' })).toBe('leaking.fyi')
  })

  it('finds none for a port on any other host outside the root domains', () => {
    expect(rootDomainOf({ state: 'tenant' })).toBeNull()
    expect(rootDomainOf({ state: 'tenant', host: 'elsewhere.example.com' })).toBeNull()
    expect(rootDomainOf({ state: 'apex', host: 'farisle.tberk.com' })).toBeNull()
  })

  it('takes the root domain of an unknown host from its resolution', () => {
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.leaking.fyi', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.localhost', rootDomain: 'localhost' })).toBe('localhost')
    expect(rootDomainOf({ state: 'unknown', host: 'far.nowhere.leaking.fyi', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
  })

  it('finds none for an unknown host under no root domain, or a missing host', () => {
    expect(rootDomainOf({ state: 'unknown', host: 'example.com' })).toBeNull()
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.example.com' })).toBeNull()
    expect(rootDomainOf({ state: 'unknown', host: null })).toBeNull()
    expect(rootDomainOf(null)).toBeNull()
  })
})

describe('isLoopbackHost', () => {
  it('knows localhost and its subdomains, and nothing that only ends like them', () => {
    expect(isLoopbackHost('localhost')).toBe(true)
    expect(isLoopbackHost('saltwick.localhost')).toBe(true)
    expect(isLoopbackHost('notlocalhost')).toBe(false)
    expect(isLoopbackHost('localhost.leaking.fyi')).toBe(false)
  })
})

describe('schemeFor', () => {
  it('is https in production, whatever the request came in on', () => {
    expect(schemeFor('saltwick.leaking.fyi', 'http:', true)).toBe('https:')
    expect(schemeFor('leaking.fyi', 'https:', true)).toBe('https:')
  })

  it('is the request\'s own on a loopback host, and in development', () => {
    expect(schemeFor('saltwick.localhost', 'http:', true)).toBe('http:')
    expect(schemeFor('saltwick.leaking.fyi', 'http:', false)).toBe('http:')
  })
})

describe('originFor', () => {
  it('keeps the scheme and port of the request on a loopback host', () => {
    expect(originFor(new URL('http://localhost:3000/leaks'), 'saltwick.localhost', true)).toBe('http://saltwick.localhost:3000')
  })

  it('leaves out a default port', () => {
    expect(originFor(new URL('https://leaking.fyi/'), 'saltwick.leaking.fyi', true)).toBe('https://saltwick.leaking.fyi')
  })

  // The leak report renders `/` in-process over plain HTTP, and the cache
  // hands that render to every visitor: its links must not say `http:`.
  it('says https in production for a page rendered by an in-process http request', () => {
    expect(originFor(new URL('http://saltwick.leaking.fyi/'), 'leaking.fyi', true)).toBe('https://leaking.fyi')
  })

  it('keeps the request\'s scheme in development', () => {
    expect(originFor(new URL('http://saltwick.leaking.fyi/'), 'leaking.fyi', false)).toBe('http://leaking.fyi')
  })
})

describe('the far island', () => {
  it('is the one seeded port on a domain of its own, below tberk.com', () => {
    expect(PORT_DOMAINS).toEqual({ farisle: 'farisle.tberk.com' })
    expect(seededPorts.map(port => port.id)).toContain('farisle')
    expect(portDomainOf('farisle')).toBe('farisle.tberk.com')
    expect(portDomainOf('saltwick')).toBeNull()
    expect(portDomainOf('toString')).toBeNull()
  })

  it('gives the module its custom domains, host to port', () => {
    expect(customDomainsOf()).toEqual({ 'farisle.tberk.com': 'farisle' })
  })

  it('has its domain as its site URL', () => {
    const farisle = seededPorts.find(port => port.id === 'farisle')!
    expect(farisle.site.url).toBe('https://farisle.tberk.com')
    for (const port of seededPorts.filter(other => other.id !== 'farisle'))
      expect(port.site.url).toBeUndefined()
  })
})

describe('portHost', () => {
  it('names a port\'s subdomain under the root domain', () => {
    expect(portHost('saltwick', SEA_ROOT_DOMAIN)).toBe('saltwick.leaking.fyi')
    expect(portHost('saltwick', 'localhost')).toBe('saltwick.localhost')
  })

  it('names the far island\'s own domain under the sea\'s root domain', () => {
    expect(portHost('farisle', SEA_ROOT_DOMAIN)).toBe('farisle.tberk.com')
  })

  it('names the far island\'s subdomain under any other root domain, which its domain does not lead to', () => {
    expect(portHost('farisle', 'localhost')).toBe('farisle.localhost')
  })
})

describe('portOrigin', () => {
  it('keeps the scheme and port of the request for a subdomain', () => {
    expect(portOrigin(new URL('http://localhost:3000/'), 'saltwick', 'localhost')).toBe('http://saltwick.localhost:3000')
    expect(portOrigin(new URL('https://gullhaven.leaking.fyi/'), 'saltwick', SEA_ROOT_DOMAIN)).toBe('https://saltwick.leaking.fyi')
    expect(portOrigin(new URL('http://localhost:3000/'), 'farisle', 'localhost')).toBe('http://farisle.localhost:3000')
  })

  it('is HTTPS on the default port for a port\'s own domain', () => {
    expect(portOrigin(new URL('https://saltwick.leaking.fyi/'), 'farisle', SEA_ROOT_DOMAIN)).toBe('https://farisle.tberk.com')
    expect(portOrigin(new URL('http://saltwick.leaking.fyi:8080/'), 'farisle', SEA_ROOT_DOMAIN)).toBe('https://farisle.tberk.com')
  })
})

describe('portAliasPlaces', () => {
  it('is the far island\'s subdomain, the bay\'s subdomain and the bay on www under the sea\'s root domain', () => {
    expect(portAliasPlaces(SEA_ROOT_DOMAIN)).toEqual(['farisle.leaking.fyi', 'calmcove.leaking.fyi', 'www.leaking.fyi/calmcove'])
  })

  it('is the bay\'s alone under another root domain, where the subdomain is the island\'s host', () => {
    expect(portAliasPlaces('localhost')).toEqual(['calmcove.localhost', 'www.localhost/calmcove'])
  })
})

describe('the capital\'s bay', () => {
  it('holds one seeded port, Calmcove, in the path of the root domain', () => {
    expect(BAY_PORTS).toEqual(['calmcove'])
    expect(seededPorts.map(port => port.id)).toContain('calmcove')
    expect(isBayPort('calmcove')).toBe(true)
    expect(isBayPort('saltwick')).toBe(false)
    expect(portPathPrefix('calmcove')).toBe('/calmcove')
    expect(portPathPrefix('saltwick')).toBe('')
  })

  /**
   * A port in the path hides the apex's own route of its name, as the path
   * guide warns: its id must be no first segment of the app's pages, server
   * routes and API, of the paths of the modules the app uses, nor a locale.
   */
  it('takes no name that is the first segment of a route of the app, or a locale code', () => {
    const root = new URL('../../', import.meta.url)
    const firstSegments = (dir: string) => readdirSync(fileURLToPath(new URL(dir, root)))
      .map(file => file.replace(/\.(?:get|post|delete|patch)?\.?(?:vue|ts)$/, '').replace(/\.(?:get|post|delete|patch)$/, ''))
    const taken = new Set([
      ...firstSegments('app/pages/'),
      ...firstSegments('server/routes/'),
      'api',
      // Nuxt's assets and error page, the module's own route, Nuxt Icon, the
      // SEO modules' routes and `@nuxtjs/i18n`'s messages.
      '_nuxt', '__nuxt_error', '__tenancy', '_i18n', '_og', '__og-image__', '__sitemap__', '__robots__', 'sitemap.xml', 'robots.txt', 'favicon.ico', '_payload.json',
      ...Object.keys(PORT_LANGUAGES),
    ])
    expect(taken).toContain('market')
    expect(taken).toContain('healthz')
    expect(taken).toContain('de')
    for (const id of BAY_PORTS)
      expect(taken, id).not.toContain(id)
  })
})

describe('portHost, portPlace and portBase in the bay', () => {
  const at = new URL('https://saltwick.leaking.fyi/market')

  it('name the root domain as the bay\'s host, and the prefix as its place', () => {
    expect(portHost('calmcove', SEA_ROOT_DOMAIN)).toBe('leaking.fyi')
    expect(portPlace('calmcove', SEA_ROOT_DOMAIN)).toBe('leaking.fyi/calmcove')
    expect(portPlace('calmcove', 'localhost')).toBe('localhost/calmcove')
  })

  it('give a port of its own host its host as its place', () => {
    expect(portPlace('saltwick', SEA_ROOT_DOMAIN)).toBe('saltwick.leaking.fyi')
    expect(portPlace('farisle', SEA_ROOT_DOMAIN)).toBe('farisle.tberk.com')
  })

  it('join the bay\'s prefix to the apex\'s origin, with the scheme and port of the request', () => {
    expect(portOrigin(at, 'calmcove', SEA_ROOT_DOMAIN)).toBe('https://leaking.fyi')
    expect(portBase(at, 'calmcove', SEA_ROOT_DOMAIN)).toBe('https://leaking.fyi/calmcove')
    expect(portBase(new URL('http://localhost:3000/'), 'calmcove', 'localhost')).toBe('http://localhost:3000/calmcove')
    expect(portBase(at, 'saltwick', SEA_ROOT_DOMAIN)).toBe('https://saltwick.leaking.fyi')
    expect(portBase(at, 'farisle', SEA_ROOT_DOMAIN)).toBe('https://farisle.tberk.com')
  })
})

describe('places', () => {
  it('are the host of a resolution, with its path prefix', () => {
    expect(placeOf({ host: 'leaking.fyi', pathPrefix: '/calmcove' })).toBe('leaking.fyi/calmcove')
    expect(placeOf({ host: 'saltwick.leaking.fyi' })).toBe('saltwick.leaking.fyi')
  })

  it('split into the host and the prefix', () => {
    expect(splitPlace('leaking.fyi/calmcove')).toEqual({ host: 'leaking.fyi', prefix: '/calmcove' })
    expect(splitPlace('saltwick.leaking.fyi')).toEqual({ host: 'saltwick.leaking.fyi', prefix: '' })
  })

  it('are read from a URL, with the bay\'s prefix only on the root domain', () => {
    expect(placeOfUrl('https://leaking.fyi/calmcove/', SEA_ROOT_DOMAIN)).toBe('leaking.fyi/calmcove')
    expect(placeOfUrl('https://leaking.fyi/calmcove', SEA_ROOT_DOMAIN)).toBe('leaking.fyi/calmcove')
    expect(placeOfUrl('https://leaking.fyi/calmcove/_og/d/x.png?a=1', SEA_ROOT_DOMAIN)).toBe('leaking.fyi/calmcove')
    expect(placeOfUrl('https://leaking.fyi/calmcovex/', SEA_ROOT_DOMAIN)).toBe('leaking.fyi')
    expect(placeOfUrl('https://leaking.fyi/found', SEA_ROOT_DOMAIN)).toBe('leaking.fyi')
    expect(placeOfUrl('https://saltwick.leaking.fyi/calmcove/', SEA_ROOT_DOMAIN)).toBe('saltwick.leaking.fyi')
    expect(placeOfUrl('not a url', SEA_ROOT_DOMAIN)).toBeNull()
  })
})

describe('strayPortBase', () => {
  const tenancy = (tenantId: string, host: string, resolver: string, pathPrefix?: string) => ({
    state: 'tenant' as const,
    tenantId,
    host,
    resolver,
    rootDomain: host.endsWith('localhost') ? 'localhost' : SEA_ROOT_DOMAIN,
    ...(pathPrefix && { pathPrefix }),
  })
  const at = (url: string) => new URL(url)

  it('sends a seeded port named in the path of the root domain or www to its own host', () => {
    expect(strayPortBase(tenancy('saltwick', 'leaking.fyi', 'path', '/saltwick'), at('https://leaking.fyi/saltwick/market'))).toBe('https://saltwick.leaking.fyi')
    expect(strayPortBase(tenancy('saltwick', 'www.leaking.fyi', 'path', '/saltwick'), at('https://www.leaking.fyi/saltwick'))).toBe('https://saltwick.leaking.fyi')
    expect(strayPortBase(tenancy('farisle', 'leaking.fyi', 'path', '/farisle'), at('https://leaking.fyi/farisle'))).toBe('https://farisle.tberk.com')
    expect(strayPortBase(tenancy('saltwick', 'localhost', 'path', '/saltwick'), at('http://localhost:3000/saltwick'))).toBe('http://saltwick.localhost:3000')
  })

  it('sends the bay\'s port on its subdomain, or in the path of www, to the bay', () => {
    expect(strayPortBase(tenancy('calmcove', 'calmcove.leaking.fyi', 'subdomain'), at('https://calmcove.leaking.fyi/market'))).toBe('https://leaking.fyi/calmcove')
    expect(strayPortBase(tenancy('calmcove', 'www.leaking.fyi', 'path', '/calmcove'), at('https://www.leaking.fyi/calmcove/'))).toBe('https://leaking.fyi/calmcove')
    expect(strayPortBase(tenancy('calmcove', 'calmcove.localhost', 'subdomain'), at('http://calmcove.localhost:3000/'))).toBe('http://localhost:3000/calmcove')
  })

  it('leaves every port at home alone, and the far island\'s subdomain to the module', () => {
    expect(strayPortBase(tenancy('calmcove', 'leaking.fyi', 'path', '/calmcove'), at('https://leaking.fyi/calmcove/'))).toBeNull()
    expect(strayPortBase(tenancy('calmcove', 'localhost', 'path', '/calmcove'), at('http://localhost:3000/calmcove'))).toBeNull()
    expect(strayPortBase(tenancy('saltwick', 'saltwick.leaking.fyi', 'subdomain'), at('https://saltwick.leaking.fyi/'))).toBeNull()
    expect(strayPortBase(tenancy('mistholm', 'mistholm.leaking.fyi', 'lookup'), at('https://mistholm.leaking.fyi/'))).toBeNull()
    expect(strayPortBase({ state: 'tenant', tenantId: 'farisle', host: 'farisle.tberk.com', resolver: 'customDomain' }, at('https://farisle.tberk.com/'))).toBeNull()
    expect(strayPortBase(tenancy('farisle', 'farisle.leaking.fyi', 'subdomain'), at('https://farisle.leaking.fyi/'))).toBeNull()
  })
})

describe('isOperatorHost', () => {
  it('is the reserved subdomain harbourmaster, in the apex state', () => {
    expect(isOperatorHost({ state: 'apex', subdomain: OPERATOR_SUBDOMAIN, reserved: true })).toBe(true)
  })

  it('is not the apex, its www, a port or an unknown host', () => {
    expect(isOperatorHost({ state: 'apex' })).toBe(false)
    expect(isOperatorHost({ state: 'apex', subdomain: 'www' })).toBe(false)
    expect(isOperatorHost({ state: 'tenant', subdomain: OPERATOR_SUBDOMAIN })).toBe(false)
    expect(isOperatorHost({ state: 'unknown' })).toBe(false)
    expect(isOperatorHost(null)).toBe(false)
  })

  it('is a name no port can be founded under', () => {
    expect(isPortName(OPERATOR_SUBDOMAIN)).toBe(false)
    expect(PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))).not.toContain(OPERATOR_SUBDOMAIN)
  })
})
