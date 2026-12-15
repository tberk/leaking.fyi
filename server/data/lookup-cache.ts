/**
 * How the lookup resolver's answers are cached: the module's defaults, set in
 * `server/tenancy.ts` from here, so the app's own count of the cache in
 * `server/utils/lookup-stats.ts` keeps the same times and bounds as the cache
 * it counts.
 *
 * A file of its own, imported by name: the module's runtime imports
 * `server/tenancy.ts`, so a value it reads while it loads cannot come from the
 * auto-imported utils, which import the module's runtime in turn.
 */
export const LOOKUP_CACHE = {
  /** Seconds a host with a founded port is kept. */
  maxAge: 60,
  /** Seconds a host with no port is kept. */
  unknownMaxAge: 10,
  /** The most hosts kept with a port, and as many without one. */
  maxEntries: 1000,
} as const
