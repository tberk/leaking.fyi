import { LOOKUP_CACHE } from './data/lookup-cache'

/**
 * The lookup resolver: finds the ports founded at the harbour office. The
 * module runs it after the `subdomain` resolver, which answers for the seeded
 * ports in `tenants`, so it is asked only about other hosts, and never about
 * `www` or the operator host, an apex and a reserved subdomain. Its answers
 * are cached in memory per host; founding a port drops the cached "no port
 * here" of its host with `invalidateTenant()`.
 *
 * Each call is a miss of that cache, which the app counts for the operator
 * host, as the module keeps no numbers on its cache.
 */
export default defineTenantResolver({
  resolve: (host, _event, { subdomain }) => {
    const row = subdomain ? findFoundedPort(useDatabase(), subdomain) : undefined
    lookupCounter.countCall(host, row?.id ?? null)
    return row ? toFoundedTenant(row) : null
  },
  cache: LOOKUP_CACHE,
})
