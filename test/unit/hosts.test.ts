import { describe, expect, it } from 'vitest'
import { seededPorts } from '../../server/data/sea'
import { OPERATOR_SUBDOMAIN, PORT_DOMAINS, SEA_ROOT_DOMAIN, customDomainsOf, isOperatorHost, originFor, portAliasHosts, portDomainOf, portHost, portOrigin, rootDomainOf } from '../../shared/utils/hosts'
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

  it('drops the first label of an uncharted subdomain, whose resolution names no root domain', () => {
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.leaking.fyi' })).toBe('leaking.fyi')
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.localhost' })).toBe('localhost')
  })

  it('finds none for a bare domain or a missing host', () => {
    expect(rootDomainOf({ state: 'unknown', host: 'example.com' })).toBeNull()
    expect(rootDomainOf({ state: 'unknown', host: 'localhost' })).toBeNull()
    expect(rootDomainOf({ state: 'unknown', host: null })).toBeNull()
    expect(rootDomainOf(null)).toBeNull()
  })
})

describe('originFor', () => {
  it('keeps the scheme and port of the request', () => {
    expect(originFor(new URL('http://localhost:3000/leaks'), 'saltwick.localhost')).toBe('http://saltwick.localhost:3000')
  })

  it('leaves out a default port', () => {
    expect(originFor(new URL('https://leaking.fyi/'), 'saltwick.leaking.fyi')).toBe('https://saltwick.leaking.fyi')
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

describe('portAliasHosts', () => {
  it('is the far island\'s subdomain under the sea\'s root domain', () => {
    expect(portAliasHosts(SEA_ROOT_DOMAIN)).toEqual(['farisle.leaking.fyi'])
  })

  it('is none under another root domain, where the subdomain is the island\'s host', () => {
    expect(portAliasHosts('localhost')).toEqual([])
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
