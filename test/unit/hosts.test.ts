import { describe, expect, it } from 'vitest'
import { originFor, rootDomainOf } from '../../shared/utils/hosts'

describe('rootDomainOf', () => {
  it('takes the root domain of the apex from its resolution', () => {
    expect(rootDomainOf({ state: 'apex', rootDomain: 'leaking.fyi' })).toBe('leaking.fyi')
  })

  it('drops the first label of a port', () => {
    expect(rootDomainOf({ state: 'tenant', host: 'saltwick.leaking.fyi' })).toBe('leaking.fyi')
    expect(rootDomainOf({ state: 'tenant', host: 'saltwick.localhost' })).toBe('localhost')
  })

  it('drops the first label of an uncharted subdomain', () => {
    expect(rootDomainOf({ state: 'unknown', host: 'nowhere.leaking.fyi' })).toBe('leaking.fyi')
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
