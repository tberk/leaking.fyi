import type { TenantCacheStats } from '#tenancy'
import type { LookupStats } from '../../shared/types/operator'

/**
 * When this server started, as an ISO time: the module counts the lookups of
 * a server instance from its start.
 */
export const SERVER_STARTED_AT = new Date(Math.round(performance.timeOrigin)).toISOString()

/**
 * The operator host's numbers on the lookup resolver's cache, from the
 * module's own count, `getTenantLookupCacheStats()`.
 *
 * Rejections count toward the total, while pending calls have no outcome yet.
 * Sharing another request's answer counts as a hit.
 */
export function toLookupStats(stats: TenantCacheStats, since: string = SERVER_STARTED_AT): LookupStats {
  const { memory, shared, rejected, resolver, failed } = stats.lookups
  const hits = memory + shared
  const calls = resolver + failed
  const lookups = hits + calls + rejected
  return {
    since,
    rejected,
    pending: stats.pending,
    lookups,
    calls,
    hits,
    hitRate: lookups ? hits / lookups : null,
    cached: { ports: stats.entries.hosts, empty: stats.entries.unknownHosts },
    cache: { maxAge: stats.maxAge, unknownMaxAge: stats.unknownMaxAge, maxEntries: stats.maxEntries },
  }
}
