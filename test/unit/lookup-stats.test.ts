import { describe, expect, it } from 'vitest'
import { LOOKUP_CACHE } from '../../server/data/lookup-cache'
import { askedLookup, createLookupCounter } from '../../server/utils/lookup-stats'

function clock(start = Date.parse('2026-12-15T12:00:00.000Z')) {
  let time = start
  return { now: () => time, advance: (ms: number) => void (time += ms) }
}

describe('askedLookup', () => {
  it('is true for a founded port, which the lookup resolver found', () => {
    expect(askedLookup({ state: 'tenant', tenantId: 'mistholm', host: 'mistholm.leaking.fyi', resolver: 'lookup', rootDomain: 'leaking.fyi', subdomain: 'mistholm' })).toBe(true)
  })

  it('is false for a seeded port, which the subdomain resolver found first', () => {
    expect(askedLookup({ state: 'tenant', tenantId: 'saltwick', host: 'saltwick.leaking.fyi', resolver: 'subdomain', rootDomain: 'leaking.fyi', subdomain: 'saltwick' })).toBe(false)
  })

  it('is true for the root domain, which no resolver before it matches', () => {
    expect(askedLookup({ state: 'apex', tenantId: null, host: 'leaking.fyi', rootDomain: 'leaking.fyi' })).toBe(true)
  })

  it('is false for www and the operator host, which never reach a resolver', () => {
    expect(askedLookup({ state: 'apex', tenantId: null, host: 'www.leaking.fyi', rootDomain: 'leaking.fyi', subdomain: 'www' })).toBe(false)
    expect(askedLookup({ state: 'apex', tenantId: null, host: 'harbourmaster.leaking.fyi', rootDomain: 'leaking.fyi', subdomain: 'harbourmaster', reserved: true })).toBe(false)
  })

  it('is true for an unknown host, and false for a malformed one or none', () => {
    expect(askedLookup({ state: 'unknown', tenantId: null, host: 'nowhere.leaking.fyi', reason: 'no-match' })).toBe(true)
    expect(askedLookup({ state: 'unknown', tenantId: null, host: null, reason: 'malformed-host' })).toBe(false)
    expect(askedLookup(null)).toBe(false)
  })
})

describe('the lookup counter', () => {
  it('starts at nothing, with no hit rate', () => {
    const { now } = clock()
    expect(createLookupCounter(now).read()).toEqual({
      since: '2026-12-15T12:00:00.000Z',
      lookups: 0,
      calls: 0,
      hits: 0,
      hitRate: null,
      cached: { ports: 0, empty: 0 },
      cache: { ...LOOKUP_CACHE },
    })
  })

  it('counts the lookups not answered by a call as hits', () => {
    const counter = createLookupCounter(clock().now)
    for (let i = 0; i < 4; i++)
      counter.countLookup()
    counter.countCall('mistholm.leaking.fyi', 'mistholm')
    expect(counter.read()).toMatchObject({ lookups: 4, calls: 1, hits: 3, hitRate: 0.75 })
  })

  it('keeps a host with a port for a minute, and one without for ten seconds', () => {
    const { now, advance } = clock()
    const counter = createLookupCounter(now)
    counter.countCall('mistholm.leaking.fyi', 'mistholm')
    counter.countCall('nowhere.leaking.fyi', null)
    counter.countCall('leaking.fyi', null)
    expect(counter.read().cached).toEqual({ ports: 1, empty: 2 })
    advance(LOOKUP_CACHE.unknownMaxAge * 1000)
    expect(counter.read().cached).toEqual({ ports: 1, empty: 0 })
    advance((LOOKUP_CACHE.maxAge - LOOKUP_CACHE.unknownMaxAge) * 1000)
    expect(counter.read().cached).toEqual({ ports: 0, empty: 0 })
  })

  it('moves a host from empty to a port when it is founded and asked again', () => {
    const counter = createLookupCounter(clock().now)
    counter.countCall('mistholm.leaking.fyi', null)
    counter.forget({ host: 'mistholm.leaking.fyi' })
    expect(counter.read().cached).toEqual({ ports: 0, empty: 0 })
    counter.countCall('mistholm.leaking.fyi', 'mistholm')
    expect(counter.read().cached).toEqual({ ports: 1, empty: 0 })
  })

  it('forgets every host of a port by its id, and no other', () => {
    const counter = createLookupCounter(clock().now)
    counter.countCall('mistholm.leaking.fyi', 'mistholm')
    counter.countCall('mistholm.localhost', 'mistholm')
    counter.countCall('fogport.leaking.fyi', 'fogport')
    counter.countCall('nowhere.leaking.fyi', null)
    counter.forget({ id: 'mistholm' })
    expect(counter.read().cached).toEqual({ ports: 1, empty: 1 })
  })

  it('holds at most as many hosts of each kind as the cache does', () => {
    const counter = createLookupCounter(clock().now)
    for (let i = 0; i < LOOKUP_CACHE.maxEntries + 50; i++)
      counter.countCall(`nowhere${i}.leaking.fyi`, null)
    counter.countCall('mistholm.leaking.fyi', 'mistholm')
    expect(counter.read().cached).toEqual({ ports: 1, empty: LOOKUP_CACHE.maxEntries })
  })
})
