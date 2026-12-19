import { describe, expect, it } from 'vitest'
import type { TenantCacheStats } from '#tenancy'
import { toLookupStats } from '../../server/utils/lookup-stats'

const since = '2026-12-16T12:00:00.000Z'

function stats(lookups: Partial<TenantCacheStats['lookups']> = {}, entries: Partial<TenantCacheStats['entries']> = {}): TenantCacheStats {
  return {
    entries: { hosts: 0, unknownHosts: 0, ...entries },
    maxEntries: 1000, pending: 0, maxPending: 1000,
    maxAge: 60,
    unknownMaxAge: 10,
    lookups: { memory: 0, shared: 0, rejected: 0, resolver: 0, failed: 0, ...lookups },
  }
}

describe('the operator host\'s numbers on the lookup cache', () => {
  it('start at nothing, with no hit rate', () => {
    expect(toLookupStats(stats(), since)).toEqual({
      since,
      pending: 0,
      rejected: 0,
      lookups: 0,
      calls: 0,
      hits: 0,
      hitRate: null,
      cached: { ports: 0, empty: 0 },
      cache: { maxAge: 60, unknownMaxAge: 10, maxEntries: 1000 },
    })
  })

  it('count an answer from memory or a concurrent lookup as a hit', () => {
    expect(toLookupStats(stats({ memory: 7, shared: 2, resolver: 3 }), since)).toMatchObject({ lookups: 12, hits: 9, calls: 3, hitRate: 0.75 })
  })

  it('counts rejected lookups without treating them as resolver calls or hits', () => {
    expect(toLookupStats(stats({ rejected: 2 }), since)).toMatchObject({ lookups: 2, rejected: 2, hits: 0, calls: 0 })
  })

  it('count a call of the resolver that threw as a call, not a hit', () => {
    expect(toLookupStats(stats({ memory: 1, resolver: 2, failed: 1 }), since)).toMatchObject({ lookups: 4, hits: 1, calls: 3, hitRate: 0.25 })
  })

  it('tell the hosts the cache holds with a port from those with none', () => {
    expect(toLookupStats(stats({}, { hosts: 4, unknownHosts: 7 }), since).cached).toEqual({ ports: 4, empty: 7 })
  })

  it('pass the cache\'s own times and bound on', () => {
    expect(toLookupStats({ ...stats(), maxAge: 300, unknownMaxAge: 5, maxEntries: 50 }, since).cache).toEqual({ maxAge: 300, unknownMaxAge: 5, maxEntries: 50 })
  })

  it('date the count from the start of this server', () => {
    const started = Date.parse(toLookupStats(stats()).since)
    expect(started).toBeLessThanOrEqual(Date.now())
    expect(started).toBeGreaterThan(Date.now() - 60 * 60 * 1000)
  })
})
