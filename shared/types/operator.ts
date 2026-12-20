import type { PublicTenant } from '#tenancy'

/**
 * How the lookup resolver's cache is doing on this server, from the module's
 * own count (`getTenantLookupCacheStats()`).
 */
export interface LookupStats {
  /** When this server started, and the count with it, as an ISO time. */
  since: string
  /** Times the cache was asked about a host. */
  lookups: number
  pending: number
  rejected: number
  /** Times the resolver ran, as the cache had no answer: the misses, those that threw included. */
  calls: number
  /** Lookups answered from the cache: from memory or a concurrent lookup. */
  hits: number
  /** `hits / lookups`, from 0 to 1, or `null` before the first lookup. */
  hitRate: number | null
  /** Hosts held in memory, including expired entries until the next lookup or eviction. */
  cached: { ports: number, empty: number }
  /** The cache's settings: seconds kept with a port and without, and the most hosts of each. */
  cache: { maxAge: number, unknownMaxAge: number, maxEntries: number }
}

/** What `GET /api/operator` answers on the operator host. */
export interface OperatorResponse {
  /** Every port, seeded then founded, by its public data only. */
  ports: (PublicTenant & { url: string })[]
  /** The most founded ports the sea holds at once. */
  foundedLimit: number
  lookup: LookupStats
}
