import type { TenantCacheStats } from '#tenancy'
import type { LookupStats } from '../../shared/types/operator'

/**
 * When this server started, as an ISO time: the module counts the lookups of
 * a server instance from its start.
 */
export const SERVER_STARTED_AT = new Date(Math.round(performance.timeOrigin)).toISOString()

/**
 * The operator host's numbers on the lookup resolver's cache, from the
 * module's own count, `getTenantCacheStats()`.
 *
 * A lookup is one question to the cache about a host. It is a hit when the
 * answer came from memory, from the lookup a concurrent request had already
 * started, or from the cache's store, and a call when the resolver ran,
 * whether it answered or threw.
 */
export function toLookupStats(stats: TenantCacheStats, since: string = SERVER_STARTED_AT): LookupStats {
  const { memory, shared, store, resolver, failed } = stats.lookups
  const hits = memory + shared + store
  const calls = resolver + failed
  const lookups = hits + calls
  return {
    since,
    lookups,
    calls,
    hits,
    hitRate: lookups ? hits / lookups : null,
    cached: { ports: stats.entries.hosts, empty: stats.entries.unknownHosts },
    cache: { maxAge: stats.maxAge, unknownMaxAge: stats.unknownMaxAge, maxEntries: stats.maxEntries },
  }
}
