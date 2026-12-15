import { describe, expect, it } from 'vitest'
import { OPERATOR_SUBDOMAIN, isOperatorHost, originFor, rootDomainOf } from '../../shared/utils/hosts'
import { PORT_NAME_HEADS, PORT_NAME_TAILS, isPortName } from '../../shared/utils/port-names'

describe('rootDomainOf', () => {
  it('takes the root domain of the apex from its resolution', () => {
    expect(rootDomainOf({ state: 'apex', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
  })

  it('takes the root domain of a port from its resolution', () => {
    expect(rootDomainOf({ state: 'tenant', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
    expect(rootDomainOf({ state: 'tenant', rootDomain: 'localhost' })).toBe('localhost')
  })

  it('finds none for a port outside the root domains, such as on a custom domain', () => {
    expect(rootDomainOf({ state: 'tenant' })).toBeNull()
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
