/**
 * The lookup resolver: finds the ports founded at the harbour office. The
 * module runs it after the `subdomain` resolver, which answers for the seeded
 * ports in `tenants`, so it is asked only about other hosts, and never about
 * `www` or the operator host, an apex and a reserved subdomain. Its answers
 * are cached in memory per host, a port for a minute and "no port here" for
 * ten seconds; founding a port drops the cached "no port here" of its host
 * with `invalidateTenant()`.
 *
 * The operator host shows the cache's numbers, which the module counts
 * (`getTenantCacheStats()`).
 */
export default defineTenantResolver((_host, _event, { rootDomain, subdomain }) => {
  if (!rootDomain || !subdomain)
    return null
  const row = findFoundedPortBySlug(useDatabase(), subdomain)
  return row ? foundedTenantAt(row, rootDomain) : null
})
