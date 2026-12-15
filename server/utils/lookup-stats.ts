import type { Tenancy } from '#tenancy'
import type { LookupStats } from '../../shared/types/operator'
import { LOOKUP_CACHE } from '../data/lookup-cache'

/**
 * Whether the lookup resolver's cache was asked about a request's host, as the
 * resolution shows it. The module runs the lookup resolver after `subdomain`,
 * for every host that is no seeded port, the root domain included, but never
 * for `www` or a reserved subdomain such as the operator host, and not for a
 * host it cannot read.
 */
export function askedLookup(tenancy: Tenancy | null | undefined): boolean {
  if (!tenancy)
    return false
  if (tenancy.state === 'tenant')
    return tenancy.resolver === 'lookup'
  if (tenancy.state === 'apex')
    return !tenancy.subdomain
  return tenancy.reason === 'no-match'
}

interface Entry {
  /** The founded port the host resolved to, or `null` for "no port here". */
  port: string | null
  expires: number
}

/** The counters behind the operator host's numbers. */
export interface LookupCounter {
  /** A request whose host the lookup resolver's cache was asked about. */
  countLookup: () => void
  /** The resolver ran for `host`, as the cache had no answer, and found `port`. */
  countCall: (host: string, port: string | null) => void
  /** The cached answers for a host, or for every host of a port, were dropped. */
  forget: (target: { host: string } | { id: string }) => void
  read: () => LookupStats
}

/**
 * Counts the lookup resolver's cache from the outside. The module keeps no
 * numbers on it, so the app counts the requests that asked the cache and the
 * calls of the resolver it made on a miss: the rest were answered from the
 * cache. Which hosts it holds is mirrored from the calls, with the cache's
 * own times and bounds, and from the app's invalidations.
 */
export function createLookupCounter(now: () => number = Date.now): LookupCounter {
  const since = new Date(now()).toISOString()
  let lookups = 0
  let calls = 0
  // Hosts with a port and hosts without, in insertion order, as the cache
  // keeps them: when one is full, the oldest is dropped first.
  const found = new Map<string, Entry>()
  const missed = new Map<string, Entry>()

  function prune(entries: Map<string, Entry>): void {
    const time = now()
    for (const [host, entry] of entries) {
      if (entry.expires <= time)
        entries.delete(host)
    }
  }

  return {
    countLookup() {
      lookups++
    },
    countCall(host, port) {
      calls++
      found.delete(host)
      missed.delete(host)
      const entries = port ? found : missed
      prune(entries)
      while (entries.size >= LOOKUP_CACHE.maxEntries)
        entries.delete(entries.keys().next().value!)
      const maxAge = port ? LOOKUP_CACHE.maxAge : LOOKUP_CACHE.unknownMaxAge
      entries.set(host, { port, expires: now() + maxAge * 1000 })
    },
    forget(target) {
      if ('host' in target) {
        found.delete(target.host)
        missed.delete(target.host)
        return
      }
      for (const [host, entry] of found) {
        if (entry.port === target.id)
          found.delete(host)
      }
    },
    read() {
      prune(found)
      prune(missed)
      // More calls than lookups cannot happen, but the counts are taken on
      // two paths, so the hits never go below none.
      const hits = Math.max(0, lookups - calls)
      return {
        since,
        lookups,
        calls,
        hits,
        hitRate: lookups ? hits / lookups : null,
        cached: { ports: found.size, empty: missed.size },
        cache: { ...LOOKUP_CACHE },
      }
    },
  }
}

/** The count of this server, since it started. */
export const lookupCounter = createLookupCounter()

/**
 * Drops the lookup resolver's cached answers with the module's
 * `invalidateTenant()`, and from the app's count of the cache. Every
 * invalidation of a port goes through here, so the operator host's numbers
 * stay true.
 */
export async function invalidatePortLookup(target: { host: string } | { id: string }): Promise<void> {
  await invalidateTenant(target)
  lookupCounter.forget(target)
}

/**
 * Counts a request as a lookup if its host was asked of the lookup resolver's
 * cache, once however many places see it: the request's context is marked.
 */
export function countLookupOnce(event: { context: Record<string, unknown> }, tenancy: Tenancy | null | undefined): void {
  if (event.context.lookupCounted || !askedLookup(tenancy))
    return
  event.context.lookupCounted = true
  lookupCounter.countLookup()
}
