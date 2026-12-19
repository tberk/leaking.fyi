import { describe, expect, it } from 'vitest'
import { OPERATOR_SUBDOMAIN, isLoopbackHost, isOperatorHost, originFor, rootDomainOf, schemeFor } from '../../shared/utils/hosts'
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

  it('says https in production for a page rendered by an in-process http request', () => {
    expect(originFor(new URL('http://saltwick.leaking.fyi/'), 'leaking.fyi', true)).toBe('https://leaking.fyi')
  })

  it('keeps the request\'s scheme in development', () => {
    expect(originFor(new URL('http://saltwick.leaking.fyi/'), 'leaking.fyi', false)).toBe('http://leaking.fyi')
  })
})

describe('isOperatorHost', () => {
  it('is the reserved subdomain harbourmaster, in the reserved state', () => {
    expect(isOperatorHost({ state: 'reserved', subdomain: OPERATOR_SUBDOMAIN })).toBe(true)
  })

  it('is not the apex, its www, a port or an unknown host', () => {
    expect(isOperatorHost({ state: 'apex' })).toBe(false)
    expect(isOperatorHost({ state: 'apex', subdomain: 'www' })).toBe(false)
    expect(isOperatorHost({ state: 'tenant', subdomain: OPERATOR_SUBDOMAIN })).toBe(false)
    expect(isOperatorHost({ state: 'unknown' })).toBe(false)
    expect(isOperatorHost({ state: 'reserved', subdomain: 'admin' })).toBe(false)
    expect(isOperatorHost(null)).toBe(false)
  })

  it('is a name no port can be founded under', () => {
    expect(isPortName(OPERATOR_SUBDOMAIN)).toBe(false)
    expect(PORT_NAME_HEADS.flatMap(head => PORT_NAME_TAILS.map(tail => head + tail))).not.toContain(OPERATOR_SUBDOMAIN)
  })
})
